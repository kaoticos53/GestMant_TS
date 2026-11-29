# 03 — Reglas de Negocio, Fórmulas y Validaciones (`docs/specs3/`)

*Lógica pura de dominio expresada de forma agnóstica mediante fórmulas matemáticas, tablas de decisión y errores de dominio.*

---

## 1. Inventario, Reservas, Entregas y Devoluciones

### 1.1 Fórmulas por Línea de Petición
Para cada `LineaPeticionRepuesto` con cantidad solicitada $Q \ge 1$:
- **Entregado (`EntregadoLinea`):**
  - Si `CantidadEntregada` está definida: $\max(0, \min(\text{CantidadEntregada}, Q))$.
  - Si es nula: $Q$ cuando el estado de la petición es `issued` o `returned`; $0$ en otro caso.
- **Pendiente de entrega (`PendienteLinea`):**
  $$\text{PendienteLinea} = \max(0, Q - \text{EntregadoLinea})$$
- **Devuelto (`DevueltoLinea`):** $\max(0, \text{CantidadDevuelta} ?? 0)$.
- **Totales de petición:** $\text{Total} = \sum Q$, $\text{Entregado} = \sum \text{EntregadoLinea}$, $\text{Pendiente} = \max(0, \text{Total} - \text{Entregado})$, $\text{Completa} \iff (\text{Total} > 0 \land \text{Entregado} \ge \text{Total})$.

### 1.2 Reglas Transaccionales
1. **Aprobación:** solo en `pending | materialReceived`. Exige `Repuesto.Stock >= Q` por cada línea. Descuenta `Stock -= Q`, suma `StockReservado += Q` y registra movimiento `request_reserve`.
2. **Entrega total o parcial:** trunca cantidades al entero inferior (`floor`); rechaza valores no finitos, menores al mínimo (`1` en entrega explícita, `0` en flujo previo a reversión) o que excedan `PendienteLinea`. Descuenta `StockReservado -= qty`. Cuando `Completa == true`, la petición pasa a `issued` y si existe incidencia vinculada en `waitingParts`, transiciona automáticamente a `repairing`.
3. **Devolución:** si no se especifican líneas, devuelve todo lo entregado neto con disposición `restock`. Exige `qty + yaDevuelto <= EntregadoLinea`. Si `restock`: `Stock += qty` (`request_return`); si `damaged`: no suma stock usable y registra `damage`. Si el neto entregado restante llega a `0`, la petición pasa a `returned`.

---

## 2. Compras, Recepciones y Reversiones

1. **Cálculo de Faltantes:** solo para peticiones en `pending | onHold | pendingSupplierQuote`. Rechaza repuestos con `EstadoCiclo == discontinued`.
   $$\text{Faltante} = \text{PendienteLinea} - \text{Repuesto.Stock}$$
   Si $\text{Faltante} > 0$, crea `PeticionCompra` (`PC-XXXX`) con motivo `newPart` si `Stock == 0` o `noStock` en otro caso.
2. **Orden de Compra (`OC-XXXX`):** todas las `PeticionCompra` agrupadas deben estar en `pending` y compartir el mismo proveedor.
3. **Recepción:** suma `Repuesto.Stock += qtyRecibida` (`purchase_reception`), actualiza `CantidadRecibida` en la línea y fija estado de orden a `completed` si todas las líneas cumplen `CantidadRecibida >= Cantidad`, o `partial` en caso contrario. Si la `PeticionRepuesto` vinculada queda cubierta, pasa a `materialReceived` y notifica al solicitante.
4. **Reversión y Retirada de Línea:** la reversión exige `Repuesto.Stock >= qtyARevertir`, descuenta stock (`supplier_return`) y reabre `PeticionCompra` a `ordered`. La retirada de línea exige `Cantidad - CantidadRecibida > 0`; si la orden queda sin líneas, pasa a `cancelled`.

---

## 3. Prevención de Ciclos en Reemplazos de Repuestos

Al asignar `RepuestoReemplazoId` a un repuesto `A`:
- Rechazar si `RepuestoReemplazoId == A`.
- Recorrer la cadena de sustitución manteniendo un conjunto de nodos visitados inicializado con `{A}`; si se encuentra un nodo ya visitado, abortar con error de dominio por ciclo detectado.

---

## 4. Incidencias, Concurrencia, Notas y Partes de Trabajo

1. **Concurrencia Optimista:** si el comando recibe `ActualizadoEnEsperado` y el registro actual posee `ActualizadoEn > ActualizadoEnEsperado`, rechazar con error de conflicto (`CONFLICT: La incidencia ha sido modificada por otro usuario`).
2. **Reasignación en Taller:** solo permitida en `workshop | waitingParts | repairing` cuando la incidencia pertenece al taller y el actor es coordinador o el técnico asignado actual.
3. **Generación Automática de Parte de Trabajo:** al cerrar una incidencia (`resolved` o `unresolved`) que tenga `EquipoId`, crear automáticamente en la misma transacción un `ParteTrabajo` (`repair`) con descripción en texto plano, notas de resolución, resumen de reparación externa y referencia de petición activa (excluyendo papelera).
4. **Ventana de Edición de Notas:** exactamente **15 minutos (900,000 ms)** desde la creación de la nota. Dentro de ese plazo, el autor puede editarla (guardando historial de versiones) o retirarla; transcurrido el plazo, queda bloqueada frente a ediciones y solo un coordinador puede ocultarla o restaurarla.

---

## 5. Códigos Públicos, Referencias, Formateo y Respaldo

- **Códigos Públicos:** longitud 8 (`XXXX-XXXX`) sobre alfabeto inequívoco de 32 caracteres sin `0`, `O`, `1`, `I`: `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`. La normalización elimina espacios/guiones y convierte a mayúsculas. Si el usuario introduce `0`, `O`, `1` o `I`, se emite advertencia de caracteres confusos sin bloquear.
- **Referencias Secuenciales:** generadas atómicamente por tipo (`INC-`, `PET-`, `PC-`, `OC-`, `EQ-`) con relleno de ceros y unicidad garantizada.
- **Validaciones Públicas:** correo con formato `local@dominio.tld` sin espacios; descripción de incidencia $\ge 10$ caracteres.
- **Formateo:** configuración regional español (`es-ES`), moneda `EUR` a 2 decimales, zona horaria de presentación del taller (almacenamiento UTC), tamaños en `KB`/`MB` con 1 decimal (`<= 0` → `0 KB`).
- **Copias de Seguridad:** formato `"pulso-taller-backup-file"` v2, frase de paso mínima de **10 caracteres**, cifrado autenticado AES-256-GCM. La restauración adquiere bloqueo exclusivo (`30 s` de latido máximo), ejecuta validación *dry-run* de todos los lotes (40 registros/lote) antes de borrar datos, guarda snapshot previo y permite deshacer o auto-recuperarse si se interrumpe. El vaciado del taller excluye terminantemente `RegistroAuditoriaSeguridad`.
