# 08 — Criterios de Aceptación y Pruebas BDD (`docs/specs2/`)

*Batería exhaustiva de escenarios **Given / When / Then** para certificar en **C# / .NET** la paridad funcional, transaccional, de seguridad, reactividad y tareas programadas.*

---

## 1. Autenticación, RBAC y Bloqueo por Mantenimiento

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-AUTH-01** | Bootstrap de administrador por `INITIAL_ADMIN_EMAIL` | No existen administradores activos o el correo verificado coincide con `INITIAL_ADMIN_EMAIL`. | El usuario completa `EnsureRoleCommand` tras autenticarse. | Recibe el rol `admin` sin correos hardcodeados en código. |
| **AC-AUTH-02** | Cuenta desactivada y revocación de sesiones | Un usuario activo tiene sesiones abiertas. | Un administrador ejecuta `SetUserActiveCommand(false)`. | Se revocan sus sesiones/tokens de refresco, cualquier Command/Query posterior falla/devuelve vacío, la UI muestra `DashboardInactiveNotice` y se registra `account_status_change` + `session_revoked` en `SecurityAuditLog`. |
| **AC-AUTH-03** | Protección de capacidades bloqueadas (`locked`) | Un administrador edita un rol personalizado o `manager` en `PermissionsView`. | Intenta activar `manageUsers`, `configurePermissions` o `viewAudit`. | El backend rechaza el Command manteniendo las capacidades bloqueadas exclusivamente para `admin`. |
| **AC-AUTH-04** | Bloqueo de escrituras durante mantenimiento | `WorkshopMaintenance` tiene un *lease* activo (`AliveAt` < `30 s`). | Otro usuario intenta ejecutar `CreatePartRequestCommand` o `VerifyIncidentCommand`. | `secureMutation` rechaza la operación informando que hay una restauración/mantenimiento en curso. |

---

## 2. Recepción Pública, Validación Binaria y Seguimiento

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-PUB-01** | Reporte público con PoW/Turnstile y envío por lotes | Un visitante completa el reto humano, adjunta hasta `6` imágenes válidas y pierde conexión temporalmente. | Reconecta y envía `ReportPublicIncidentCommand` por lotes (`<= 10` borradores). | Se deduplica por `ClientDraftId`, se reclaman los `ReportUpload`, se asignan `INC-XXXX` y `XXXX-XXXX`, se vincula equipo si coincide unívocamente y se encolan correos + sincronización RAG. |
| **AC-PUB-02** | Rechazo de adjunto por *magic bytes* o extensión peligrosa | Un usuario intenta subir un `.exe` o un `.pdf` falso sin cabecera `%PDF-` / imagen sin firma binaria. | Invoca `VerifyManualPdfProcess` o `AttachPublicReportImageProcess`. | El servidor rechaza la subida, elimina físicamente el blob temporal y no crea referencia en BD. |
| **AC-PUB-03** | Seguimiento público con normalización, confusables y rate limit | Existe incidencia `AB23-CD45`. | El visitante consulta `ab23 cd45` o supera `30` consultas/hora por código (`150` globales). | Al normalizar encuentra y proyecta datos públicos sanitizados; si contiene `0`/`O`/`1`/`I` advierte sin bloquear; al superar la cuota responde error de límite de tasa. |

---

## 3. Incidencias, Concurrencia Optimista, Notas y Equipos

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-INC-01** | Concurrencia optimista en incidencias | Dos técnicos cargan una incidencia con `UpdatedAt = T1`. | El técnico A la actualiza (`UpdatedAt = T2`) y luego el técnico B envía `ExpectedUpdatedAt = T1`. | El servidor rechaza la petición del técnico B con `"CONFLICT: La incidencia ha sido modificada por otro usuario..."`. |
| **AC-INC-02** | Ventana de edición de notas (`15 min`) | Un técnico crea una nota de ciclo de vida en una incidencia. | Intenta editarla a los `10 min` vs. a los `16 min`. | A los `10 min` se actualiza guardando versión previa; a los `16 min` se rechaza la edición. |
| **AC-INC-03** | Parte de trabajo automático y estado del equipo al cerrar | Una incidencia vinculada a un equipo en `InWorkshop` o `ExternalRepair`. | Se ejecuta `CloseIncidentCommand` o `VerifyIncidentCommand` (`onsite`/`unresolved`). | En la misma transacción se crea `MaintenanceRecord` (`Kind = Repair`), el equipo vuelve a `Operational` y se difunde `IncidentsUpdated` + `EquipmentUpdated` por SignalR. |

---

## 4. Peticiones, Inventario, Compras y Prevención de Ciclos

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-REQ-01** | Reserva, entrega parcial y desbloqueo de incidencia | Petición vinculada a incidencia `WaitingParts` con línea `Quantity = 5` y `SparePart.Stock = 5`. | Se aprueba (`Approve`) y se entregan `3` unidades (`IssueLines`), luego las `2` restantes. | Al aprobar: `Stock = 0`, `ReservedStock = 5` (`RequestReserve`). Con `3`: `Delivered = 3`, `ReservedStock = 2`, sigue `Approved`. Con `2` más: `Delivered = 5`, `Status = Issued` y la incidencia pasa a `Repairing`. |
| **AC-REQ-02** | Devolución de material sano vs. dañado | Una línea tiene `5` unidades entregadas. | Se devuelven `2` con `Restock` y `1` con `Damaged`. | `Stock` sube `+2` (`RequestReturn`), la unidad dañada registra `Damage` sin sumar stock usable y `ReturnedQuantity = 3`. |
| **AC-PUR-01** | Faltantes, orden de compra, recepción y reversión | Repuesto activo con `Stock = 1`, petición por `4`, y orden `OC-0001` creada para proveedor X. | Se recibe la orden (`+3` unidades) y posteriormente se revierte la recepción. | Al recibir: `Stock = 4`, `Order = Completed`, `PartRequest = MaterialReceived`. Al revertir (si `Stock >= 3`): `Stock = 1` (`SupplierReturn`), `PurchaseRequest = Ordered`. |
| **AC-INV-01** | Detección de ciclos en sustitutos de repuesto | Repuesto `A` tiene `ReplacementPartId = B`. | Se intenta actualizar `B` con `ReplacementPartId = A`. | `validateReplacementPart` detecta el ciclo y rechaza el Command. |

---

## 5. Buzón Zimbra, Aislamiento IA, Respaldo y Crons

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-MAIL-01** | Aislamiento estricto de buzón e índice RAG privado | Usuario A y Usuario B tienen cuentas Zimbra y chunks `Scope = Mailbox`. | Usuario B ejecuta búsqueda híbrida RAG o consulta cabeceras de correo. | Las queries filtran estrictamente por `OwnerUserId == B.Id`; jamás retorna correos ni chunks de A. |
| **AC-BKP-01** | *Dry-Run*, *Rollback* y recuperación automática de respaldo | Archivo de respaldo cifrado válido (`>= 10` chars passphrase) con un lote corrupto o caída simulada a mitad de restauración. | Se ejecuta `RestoreBackupProcess` o se interrumpe superando `30 s` de `AliveAt`. | Si falla en *dry-run*, no borra ningún dato productivo; si cae en inserción, el cron `recoverInterruptedRestore` (cada `1 min`) restaura automáticamente el snapshot previo. |
| **AC-RES-01** | Vaciado de taller e inmutabilidad de `SecurityAuditLog` | Existen incidencias, repuestos y registros en `SecurityAuditLog`. | El administrador ejecuta `ResetWorkshopProcess`. | Se limpian las tablas operativas, `SecurityAuditLog` conserva el 100 % de sus filas previas y añade el evento `workshop_reset`. |
| **AC-CRON-01** | Idempotencia de las 22 tareas programadas | Planificador Hangfire/Quartz activo. | Se disparan los 22 trabajos (archivo automático, purgas de papelera/tokens/outbox, sync Zimbra, autoetiquetado, vectorización RAG, informe semanal, recuperación de backup). | Cada trabajo es idempotente, respeta sus límites de lote/tiempo y deja trazabilidad auditable sin duplicar efectos. |
