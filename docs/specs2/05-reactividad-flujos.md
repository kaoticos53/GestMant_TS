# 05 — Flujos End-to-End y Matriz de Reactividad en Tiempo Real (`docs/specs2/`)

*Define los flujos transaccionales completos y separa estrictamente qué eventos requieren difusión en vivo por **SignalR** a otros usuarios conectados frente a qué acciones solo requieren refresco local del cliente.*

---

## 1. Flujos de Negocio End-to-End

### 1.1 Reporte Público Anónimo con Evidencia Fotográfica
1. El visitante abre `/reportar`. El cliente consulta el modo anti-bot (`turnstile | pow | none`) y catálogos públicos.
2. Si adjunta imágenes, solicita ticket de subida firmado (`30 subidas/hora` por límite público), sube el binario al BlobStorage y confirma el adjunto tras validar tamaño y *magic bytes* en servidor.
3. Al enviar el formulario (o sincronizar borradores offline por lotes `<= 10`), el backend deduplica por `ClientDraftId`, genera referencia `INC-XXXX` y código público `XXXX-XXXX`, vincula `Equipment` si hay coincidencia unívoca, persiste `Incident` (`Reported`), notifica a coordinadores, programa envío de correos (`notifyReporter`, `notifyStaff`) y actualiza el índice RAG.

### 1.2 Ciclo Completo: Incidencia → Petición → Compra → Recepción → Entrega → Cierre
1. **Asignación:** Un coordinador asigna técnico o el técnico se autoasigna (`Reported → Assigned`).
2. **Petición de repuesto:** Se crea `PartRequest` (`PET-XXXX`) asociada a `IncidentId`. La incidencia pasa atómicamente a `WaitingParts` y se notifica al técnico asignado.
3. **Compra de faltantes:** Si `SparePart.Stock < Line.Quantity`, `RequestPurchase` genera `PurchaseRequest` (`Pending`) excluyendo repuestos `Discontinued`. `CreatePurchaseOrder` agrupa peticiones de un mismo proveedor en `PurchaseOrder` (`OC-XXXX`). `ReceivePurchaseOrder` suma `SparePart.Stock`, registra `StockMovement` (`PurchaseReception`), actualiza la orden (`Partial | Completed`) y cambia la `PartRequest` cubierta a `MaterialReceived` notificando al solicitante.
4. **Aprobación y entrega:** `ApprovePartRequest` reserva stock (`Stock -= qty`, `ReservedStock += qty`, `RequestReserve`). `IssuePartRequestLines` descuenta `ReservedStock`; al completarse, la petición pasa a `Issued` y desbloquea la incidencia (`WaitingParts → Repairing`).
5. **Cierre y trazabilidad:** `Verify` (onsite/unresolved) o `Close` crea automáticamente `MaintenanceRecord` (`Repair`) si hay `EquipmentId`, actualiza `Equipment.OperationalState = Operational`, cierra la incidencia (`Resolved | Unresolved`) y programa correo y actualización RAG.

### 1.3 Restauración Segura de Copia de Seguridad con Rollback Automático
1. El administrador sube el archivo `.json` cifrado, lo descifra con la frase de paso ($\ge 10$ caracteres) y lanza `RestoreBackupProcess`.
2. El servidor adquiere el *lease* exclusivo `"restore"` en `WorkshopMaintenance` (bloqueando comandos de escritura del taller).
3. Ejecuta validación **dry-run** completa sobre todos los lotes (de `40` registros) dentro de una transacción revertida antes de tocar datos reales.
4. Guarda el snapshot previo en `WorkshopRestoreSnapshot` (`Saving`), vacía e inserta (`Clearing → Inserting`) renovando `AliveAt` cada lote, y abre la ventana temporal de `UndoRestore`.
5. Si el proceso cae y `now - AliveAt > 30 s`, el cron de cada `1 min` (`recoverInterruptedRestore`) revierte automáticamente al snapshot previo.

### 1.4 Sincronización de Buzón Zimbra → Autoetiquetado IA → Incidencia
1. `StartMailSyncCommand` crea un `BackgroundJob` (`mail_sync`) y toma *lease* de `15 min` en `MailAccount`.
2. El proceso en segundo plano ejecuta SOAP contra Zimbra (`AuthRequest`, `GetFolderRequest`, `SyncRequest`/`SearchRequest`), guarda cabeceras en `MailHeader` y carpetas en `MailFolder`, y actualiza memoria RAG privada del usuario.
3. `AutoTagFolderProcess` evalúa primero `MailTagRule` deterministas (0 tokens) y luego clasifica cabeceras restantes con LLM.
4. Al abrir un mensaje, `OpenMailMessageProcess` descarga el RFC822, almacena cuerpo/adjuntos en BlobStorage y purga antiguos si excede `CacheLimitBytes`.
5. `CreateIncidentFromMailCommand` crea atómicamente una incidencia y registra la compartición en `MailShare`.

---

## 2. Matriz de Reactividad en Tiempo Real (SignalR vs. Refresco Local)

En .NET, **no todas las vistas requieren suscripción WebSocket/SignalR**. La siguiente matriz separa los eventos que **deben difundirse en tiempo real** a otros usuarios conectados de las operaciones que se resuelven con respuesta directa HTTP + refresco local:

| Evento / Cambio de Dominio | ¿Requiere SignalR en vivo? | Destinatarios / Canales SignalR | Vistas Afectadas |
|---|:---:|---|---|
| Creación, transición, asignación, notas o documentos de **Incidencia** | **Sí** | Grupo `workshop-staff` + `incident:{id}` | `IncidentsView`, `IncidentDetailSheet`, `DashboardStats`, `EquipmentDetailSheet` |
| Creación, aprobación, entrega, devolución o cambio de **Petición de Repuesto** | **Sí** | Grupo `workshop-staff` + `request:{id}` | `RequestsView`, `RequestDetailSheet`, `IncidentsView`, `DashboardStats` |
| Creación, recepción, reversión o cancelación de **Orden/Petición de Compra** | **Sí** | Grupo `purchasing-staff` | `PurchasingView`, `InventoryView`, `RequestsView` |
| Ajuste de stock, conteo o edición de **Repuesto** | **Sí** | Grupo `inventory-staff` | `InventoryView`, `PartDetailSheet`, `DashboardStats` |
| Cambio de estado operativo, préstamo, baja o mantenimiento de **Equipo** | **Sí** | Grupo `workshop-staff` | `EquipmentView`, `EquipmentDetailSheet`, `IncidentsView` |
| Nueva **Notificación** de usuario | **Sí** | Usuario específico `user:{userId}` | Campana global en `DashboardHeader` |
| Nuevo **Mensaje interno** de chat | **Sí** | Destinatario y remitente `user:{userId}` | Panel/hilo de mensajería |
| Progreso o finalización de **Trabajo en Segundo Plano** (`BackgroundJob`) | **Sí** | `user:{userId}` (y `admins` si es global) | `BackgroundJobsLogDialog`, `MailboxView`, `WorkshopSettingsView` |
| Activación/liberación de **Bloqueo de Mantenimiento** (`WorkshopMaintenance`) | **Sí** | Broadcast global `workshop-all` | Banner de mantenimiento y progreso en `WorkshopBackupSection` |
| Cambio en **Roles o Permisos** (`Role`, `UserRoleAssignment`) | **Sí** | `user:{affectedUserId}` (o grupo `role:{roleKey}`) | `DashboardSidebar`, `PermissionsView`, recarga de guardas de acceso |
| Alta/edición/borrado de **Manual** o **Catálogo** | **Opcional / Bajo tráfico** | `workshop-staff` (o refresco tras mutación) | `ManualsView`, selectores de catálogos |
| Sincronización/etiquetado de **Buzón personal** | **Sí (por usuario)** | `user:{ownerUserId}` | `MailboxView` |
| Cambio de **preferencias UI** (`sidebarWidth`, densidad, ordenación, tema, lente analítica, descartar alerta) | **No (Refresco local)** | Ninguno (respuesta HTTP + estado cliente/`localStorage`) | Solo sesión local del usuario |
| Previsualización de **Informe semanal / Informes de incidencias / Consultas de búsqueda o Analítica** | **No (Refresco local)** | Ninguno (Query HTTP bajo demanda) | Solo pestaña/diálogo activo del usuario |
| Edición de **Borrador de matriz de permisos** antes de guardar o **Prueba de conexión SMTP/IA/Zimbra** | **No (Refresco local)** | Ninguno (respuesta directa del endpoint) | Solo diálogo/pestaña de ajustes |
| Consulta pública `/seguimiento/:codigo` | **No (Polling/Refresco bajo demanda)** | Ninguno (evita abrir canales SignalR anónimos) | `FollowIncident` / `TrackingCard` |
