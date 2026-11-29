# 03 — Reglas de Negocio, Algoritmos y Validaciones (`docs/specs2/`)

*Especificación pura de dominio extraída de `src/lib/` y `src/convex/`, expresada mediante fórmulas, tablas de decisión, expresiones regulares y errores de dominio explícitos.*

---

## 1. Inventario, Reservas, Entregas y Devoluciones (`src/lib/requestFlow.ts`, `src/convex/partRequests.ts`)

### 1.1 Fórmulas de Cantidad por Línea (`src/lib/requestFlow.ts:226-306`)
Para cada `PartRequestLine` con `Quantity` solicitada ($Q \ge 1$):
- **Cantidad entregada (`lineDelivered`):**
  - Si `DeliveredQuantity != null`: $\text{clamp}(\text{DeliveredQuantity}, 0, Q) = \max(0, \min(\text{DeliveredQuantity}, Q))$.
  - Si `DeliveredQuantity == null`: $Q$ cuando el estado de la petición es `Issued` o `Returned`; `0` en cualquier otro estado.
- **Cantidad pendiente de entrega (`lineRemaining`):**
  $$\text{Remaining} = \max(0, Q - \text{Delivered})$$
- **Cantidad devuelta (`lineReturned`):**
  $$\text{Returned} = \max(0, \text{ReturnedQuantity} ?? 0)$$
- **Agregado de petición (`requestDelivery`):**
  - `TotalUnits` = $\sum Q$
  - `DeliveredUnits` = $\sum \text{Delivered}$
  - `ReturnedUnits` = $\sum \text{Returned}$
  - `PendingUnits` = $\max(0, \text{TotalUnits} - \text{DeliveredUnits})$
  - `IsComplete` = $\text{TotalUnits} > 0 \land \text{DeliveredUnits} \ge \text{TotalUnits}$

### 1.2 Reglas Transaccionales de Peticiones
1. **Aprobación y Reserva (`partRequests.approve`):**
   - Solo válida si `Status ∈ {Pending, MaterialReceived}`.
   - Para cada línea: requiere `SparePart.Stock >= Line.Quantity`. Si falla, lanza error de dominio con el nombre/código del repuesto insuficiente.
   - En la misma transacción: `SparePart.Stock -= Line.Quantity`, `SparePart.ReservedStock += Line.Quantity`, y crea `StockMovement` con `Kind = RequestReserve`, `Delta = -Line.Quantity`.
2. **Entrega Total o Parcial (`buildDeliveryQuantityMap`, `src/convex/_partRequests/helpers.ts:147-180`):**
   - Trunca cada cantidad a entero: `qty = floor(entry.Quantity)`.
   - Rechaza si `!IsFinite(qty)` o `qty < minQuantity` (`minQuantity = 1` en entrega explícita por líneas; `0` en flujo de entrega parcial previa a reversión).
   - Rechaza si `qty + alreadyDelivered > Remaining`.
   - Descuenta `SparePart.ReservedStock -= qty`, incrementa `Line.DeliveredQuantity += qty` y fija `Line.DeliveredAt = now`.
   - Si `IsComplete == true`: la petición transiciona a `Issued` y si tiene `IncidentId` vinculada en estado `WaitingParts`, desbloquea automáticamente la incidencia a `Repairing`.
3. **Devolución de Material (`planMaterialReturn`, `src/lib/requestFlow.ts:589-689`):**
   - Si no se especifican líneas, planifica la devolución completa de todas las unidades entregadas netas con `Disposition = Restock`.
   - Trunca `qty = floor(entry.Quantity)` y exige `qty + alreadyReturned <= Delivered`.
   - Si `Disposition == Restock`: `SparePart.Stock += qty`, registra `StockMovement` con `Kind = RequestReturn`, `Delta = +qty`.
   - Si `Disposition == Damaged`: no incrementa el stock disponible y registra `StockMovement` con `Kind = Damage`, `Delta = 0` (o trazabilidad de merma).
   - Si tras la devolución `RemainingDeliveredUnits == 0`, la petición transiciona a `Returned`.

---

## 2. Compras, Recepciones y Reversiones (`src/lib/purchaseFlow.ts`, `src/convex/purchasing.ts`)

1. **Detección de Faltantes (`missingLines`, `src/convex/_purchasing/helpers.ts:330-363`):**
   - Solo permitida si la petición está en `Pending | OnHold | PendingSupplierQuote`.
   - Excluye/rechaza repuestos con `LifecycleStatus == Discontinued` (`isPartPurchasable`, `src/lib/partLifecycle.ts:32-34`).
   - Fórmula de faltante:
     $$\text{Missing} = \text{Remaining} - \text{SparePart.Stock}$$
   - Solo genera `PurchaseRequest` cuando $\text{Missing} > 0$, asignando `Reason = (Stock == 0 ? NewPart : NoStock)`.
2. **Creación de Orden de Compra (`purchasing.createOrder`):**
   - Todas las `PurchaseRequest` seleccionadas deben estar en estado `Pending` y compartir exactamente el mismo `SupplierId` / proveedor normalizado.
   - Asigna referencia secuencial `OC-XXXX` y cambia las peticiones de compra a `Ordered`.
3. **Recepción de Mercancía (`applyReception`, `src/convex/_purchasing/helpers.ts:89-240`):**
   - Suma `SparePart.Stock += qtyReceived` y registra `StockMovement` con `Kind = PurchaseReception`, `Delta = +qtyReceived`.
   - Nuevo estado de orden: `Completed` si `lines.All(l => l.ReceivedQuantity >= l.Quantity)`; en caso contrario `Partial`.
   - Cuando una `PartRequest` vinculada tenía faltantes pendientes y quedan cubiertos tras la recepción, transiciona automáticamente a `MaterialReceived` y emite notificación al solicitante.
4. **Reversión de Recepción y Retirada de Línea (`planReceptionReversal`, `planOrderLineRemoval`, `src/lib/purchaseFlow.ts:246-332`):**
   - Reversión exige que `SparePart.Stock >= qtyToReverse`; de lo contrario rechaza la operación.
   - Descuenta `SparePart.Stock -= qtyToReverse`, registra `StockMovement` con `Kind = SupplierReturn`, reduce `Line.ReceivedQuantity` y reabre `PurchaseRequest` a `Ordered`.
   - Retirada de línea exige `Line.Quantity - Line.ReceivedQuantity > 0`; si tras retirar la línea la orden queda vacía, transiciona a `Cancelled`.

---

## 3. Ciclo de Vida de Repuestos y Prevención de Ciclos (`src/lib/partLifecycle.ts`)

- **Validación de reemplazo (`validateReplacementPart`, `partLifecycle.ts:40-65`):**
  - Si `ReplacementPartId == PartId`: error de dominio (auto-referencia prohibida).
  - Recorre la cadena de sustitución `cursor = nextById[cursor]` manteniendo un conjunto `visited = { PartId }`. Si `cursor ∈ visited`, aborta con error de dominio por ciclo detectado.

---

## 4. Incidencias, Concurrencia Optimista, Notas y Equipos (`src/convex/incidents.ts`, `src/lib/incidentFlow.ts`)

1. **Concurrencia Optimista (`assertIncidentNotModified`, `src/convex/_incidents/helpers.ts:142-152`):**
   - Si el comando recibe `ExpectedUpdatedAt` y `Incident.UpdatedAt > ExpectedUpdatedAt`, rechaza con código de conflicto:
     - Error: `"CONFLICT: La incidencia ha sido modificada por otro usuario. Recarga antes de guardar."`
2. **Pertenencia al Taller y Reasignación (`src/lib/incidentFlow.ts:234-282`):**
   - `IsIncidentInWorkshop` es verdadero si `Status == Workshop` o existe `WorkshopAssigneeId`.
   - `CanChangeWorkshopTechnician` requiere que el estado permita `ReassignWorkshop` (`Workshop | WaitingParts | Repairing`), `IsIncidentInWorkshop == true` y el actor sea coordinador (`admin` o `manager`) o sea el `WorkshopAssigneeId` actual.
3. **Generación Automática de Parte de Trabajo (`createHistorySheet`, `src/convex/_incidents/helpers.ts:155-200`):**
   - Al cerrar (`Verify` en sitio / sin resolución o `Close`), si la incidencia tiene `EquipmentId != null`, crea automáticamente en la misma transacción un registro `MaintenanceRecord` (`Kind = Repair`) con la descripción en texto plano, notas de resolución, resumen de reparación externa (si existió) y referencia de la petición de repuesto activa vinculada (excluyendo papelera).
4. **Ventana de Edición de Notas (`NOTE_EDIT_WINDOW_MS`, `src/lib/workshop.ts:627`):**
   - Constante exacta: **`15 minutos` (`900,000 ms`)** desde `CreatedAt`.
   - Dentro de la ventana, el autor original puede editar la nota (guardando la versión previa en historial de versiones) o retirarla. Pasados 15 minutos, la nota es inmutable para edición; solo un coordinador puede realizar borrado lógico reversible y restauración.

---

## 5. Códigos Públicos, Referencias Secuenciales, Regex y Formateo

### 5.1 Códigos Públicos (`src/lib/publicCode.ts`)
- **Alfabeto sin caracteres ambiguos (32 símbolos, excluye `0`, `O`, `1`, `I`):**
  `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`
- **Formato:** 8 caracteres agrupados `XXXX-XXXX`.
- **Normalización (`normalizePublicCode`):** elimina espacios en blanco y guiones (`[\s-]+`) y convierte a mayúsculas invariantes.
- **Detección de confusables:** si la entrada cruda contiene `0`, `O`, `1`, `I`, la consulta pública muestra advertencia contextual al usuario sin bloquear el intento tras normalizar.

### 5.2 Referencias Secuenciales (`src/lib/references.ts`, `src/convex/references.ts`)
- Generación atómica mediante contador transaccional (`ReferenceCounter`) por tipo (`incident`, `partRequest`, `purchaseRequest`, `purchaseOrder`, `equipment`), con relleno de ceros a la izquierda (p. ej. `INC-0001`, `PET-0001`, `SC-0001`, `OC-0001`, `EQ-0001`) y verificación de unicidad.

### 5.3 Validación de Correo y Formateo (`src/lib/workshopFormatters.ts`, `helpers.ts`)
- **Validación de email en reporte público (`looksLikeEmail`):** exige formato `local@dominio.tld` sin espacios y con al menos un punto en el dominio; descripción de incidencia pública $\ge 10$ caracteres.
- **Locale y Moneda:** `"es-ES"`, moneda `"EUR"`, redondeo estándar a 2 decimales para importes monetarios.
- **Fechas y Tamaños:** fecha corta (`"05 oct 2026"`), fecha y hora (`"05 oct 2026, 09:41"`), zona horaria operativa del taller (`Europe/Madrid` en presentación, almacenamiento UTC en Unix ms / `DateTimeOffset`). Tamaños de archivo en `KB` / `MB` con 1 decimal (`<= 0` → `"0 KB"`).

### 5.4 Ordenación y Reglas de Cola
- **Incidencias:** ordenación soportada por `recent` (`CreatedAt DESC`), `oldest` (`CreatedAt ASC`), `updatedRecent` (`UpdatedAt DESC`), `updatedOldest` (`UpdatedAt ASC`), `priority` (`Urgent > High > Medium > Low`, desempate `CreatedAt DESC`) y `queue` (activas prioritarias primero).
- **Peticiones:** ordenación por `recent`, `oldest` y `queue` (`Urgent > Normal > Low` y estado pendiente primero).

---

## 6. Copias de Seguridad, Validación *Dry-Run*, *Rollback* y Mantenimiento

1. **Formato del Archivo de Respaldo (`src/lib/backupFile.ts:10-14`):**
   - Cabecera identificadora `"pulso-taller-backup-file"`, versión `2`.
   - Frase de paso obligatoria con longitud mínima de **`10` caracteres** (`MIN_BACKUP_PASSPHRASE`), compresión previa y cifrado autenticado (AES-256-GCM).
2. **Proceso Transaccional de Restauración (`src/convex/workshopBackup.ts:975-1450`):**
   - Adquiere bloqueo exclusivo (*lease*) `Kind = Restore` en `WorkshopMaintenance` con expiración de inactividad de **`30 segundos`**. Mientras esté activo, cualquier comando de escritura de negocio es rechazado por mantenimiento en curso.
   - Ejecuta validación **dry-run** completa de todos los lotes de tablas (tamaño de lote `BACKUP_CHUNK_SIZE = 40`) antes de borrar ningún dato real; cualquier fallo de esquema o integridad revierte el *dry-run* sin efectos colaterales.
   - Guarda snapshot previo en `WorkshopRestoreSnapshot` (`Phase = Saving`), vacía tablas operativas (`Clearing`) e inserta el respaldo (`Inserting`) renovando el latido `AliveAt` en cada lote.
   - Habilita ventana de deshacer (`UndoRestore`) y marca `Phase = Completed`.
   - Si el proceso se interrumpe (`now - AliveAt > 30 s`), la tarea programada de recuperación automática (`recoverInterruptedRestore`, cada `1 minuto`) revierte automáticamente al snapshot previo.
3. **Vaciado de Taller (`WorkshopReset`, `src/convex/workshopReset.ts`):**
   - Borra todas las tablas operativas definidas en `RESET_TABLES`, **excluyendo terminantemente `SecurityAuditLog`** (inmutable por política de seguridad).
