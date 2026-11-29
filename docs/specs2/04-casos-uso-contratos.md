# 04 — Catálogo de Casos de Uso y Contratos (CQRS, HTTP y Tareas Programadas) (`docs/specs2/`)

*Contratos agnósticos de plataforma estructurados en **Commands**, **Queries Proyectadas** (con `JOIN`s reales sin N+1), **Procesos Asíncronos**, **22 Tareas Programadas** y **Endpoints HTTP**.*

---

## Convención Transversal de Autorización y Mantenimiento
- **Commands protegidos (`secureMutation`, `src/convex/_auth/secureMutation.ts`):**
  1. Verifican usuario autenticado no anónimo y `Active == true`.
  2. Verifican capacidad RBAC requerida (`admin` siempre permitido) y propiedad del recurso si aplica.
  3. Verifican ausencia de bloqueo activo en `WorkshopMaintenance` (`AliveAt` < `30 s`), rechazando con error de mantenimiento si está en curso una restauración o reset.
- **Queries protegidas (`memberOrNull`, `src/convex/permissions.ts`):**
  - Si no hay sesión activa o es invitado/inactivo, retornan colección vacía o `null` (salvo endpoints explícitamente públicos).

---

## 1. Dominio Incidencias (`src/convex/incidents.ts`, `incidentMail.ts`, `_incidents/*`)

### 1.1 Commands
1. **`ReportPublicIncidentCommand` (`incidents.report` / `reportBatch`, pública):**
   - *Autorización:* Pública (con `VerifyHumanChallenge`: Turnstile o PoW HMAC; `reportBatch` máx. `10` borradores).
   - *Entrada:* `{ ClientDraftId?, ReporterName, ReporterRole?, ReporterEmail, Location?, EquipmentKind?, Model?, SerialNumber?, Description (>= 10 chars), ReportedAt, Priority, ImageTickets[]?, Challenge }`.
   - *Precondiciones:* Reto humano válido y no reutilizado (`PublicChallengeUsed`); tasa pública admitida; `Description.Length >= 10`; email válido.
   - *Lógica:* Deduplica por `ClientDraftId`; reclama adjuntos en `ReportUpload`; genera referencia `INC-XXXX` y `PublicCode` (`XXXX-XXXX`); vincula `Equipment` por número de serie/modelo si hay coincidencia única; inserta `Incident` en estado `Reported` e historial inicial; notifica a coordinadores.
   - *Efectos secundarios:* Encola envío de correo al reportante y al staff (`incidentMail.notifyReporter`/`notifyStaff`) y sincronización RAG (`aiMemory.syncWorkshopEntity`).
   - *Salida:* `{ IncidentId, Reference, PublicCode }`.
2. **`AssignIncidentCommand` / `SelfAssignIncidentCommand` (`incidents.assign`, `selfAssign`):**
   - *Autorización:* `manageIncidents` (o `viewIncidents` + `manageIncidents` según política de autoasignación).
   - *Entrada:* `{ IncidentId, AssigneeId, ExpectedUpdatedAt?, Note? }`.
   - *Lógica:* Valida concurrencia optimista (`assertIncidentNotModified`) y transición `Assign`/`SelfAssign` en `incidentFlow`; actualiza `AssigneeId`, `Status = Assigned`, añade entrada en `IncidentHistoryEntry`.
3. **`VerifyIncidentCommand` (`incidents.verify`):**
   - *Autorización:* `incidentWorkerPolicy("any")` (coordinador o técnico asignado).
   - *Entrada:* `{ IncidentId, Outcome ("onsite"|"workshop"|"unresolved"), WorkshopAssigneeId?, Note?, ExpectedUpdatedAt? }`.
   - *Lógica:* Valida transición (`VerifyOnsite` → `Resolved`, `VerifyWorkshop` → `Workshop`, `VerifyUnresolved` → `Unresolved`). Si cierra (`Resolved`/`Unresolved`) y existe `EquipmentId`, ejecuta `createHistorySheet` (`MaintenanceRecord` `Kind = Repair`) y restaura `Equipment.OperationalState = Operational`. Si pasa a `Workshop`, actualiza `Equipment.OperationalState = InWorkshop`.
4. **`SendToExternalRepairCommand` / `ReceiveFromExternalRepairCommand` (`sendToExternalRepair`, `receiveFromExternalRepair`):**
   - *Autorización:* `manageIncidents` / trabajador asignado.
   - *Lógica:* `SendExternal` captura `EquipmentSnapshot` inmutable, datos de taller externo/RMA, cambia `Incident.Status = ExternalRepair` y `Equipment.OperationalState = ExternalRepair`. `ReturnExternal` registra recepción, coste `decimal(18,2)`, albarán opcional y devuelve a `Workshop` / `InWorkshop`.
5. **`CloseIncidentCommand` / `ReopenIncidentCommand` / `ChangePriorityCommand` / `CreateRecurrenceCommand`:**
   - Validan máquina de estados `incidentFlow`, concurrencia optimista, actualizan equipo, crean `MaintenanceRecord` al cerrar y encolan correo/IA.
6. **Documentos y Notas (`_incidents/documents.ts`, `_incidents/notes.ts`):**
   - `AttachDocument`, `UpdateDocument`, `RemoveDocument` (`manageIncidents`): registran trazabilidad obligatoria en `IncidentDocumentLog` y notifican si la incidencia ya estaba cerrada.
   - `AddNote`, `UpdateNote`, `RestoreNoteVersion`, `RemoveNote`, `RestoreNote`: `UpdateNote` exige autoría y `now - CreatedAt <= 15 min` (`NOTE_EDIT_WINDOW_MS`).
7. **Archivo y Papelera (`_incidents/trash.ts`):**
   - `ArchiveIncident`, `UnarchiveIncident`, `ArchiveClosedBefore`, `WithdrawIncident`, `RestoreIncident`, `DeleteIncidentNow` (`manageIncidents`).

### 1.2 Queries Proyectadas (SQL `JOIN` único)
- **`GetIncidentsQuery` / `GetIncidentsPaginatedQuery` (`incidents.list`, `paginatedList`):** Proyecta incidencias activas con `LEFT JOIN` a `Equipment`, `User` (asignado y taller) y conteo de documentos/peticiones en una sola consulta SQL. Filtros: `Status`, `MineOnly`, `Priority`, búsqueda Full-Text; ordenación: `recent`, `oldest`, `updatedRecent`, `updatedOldest`, `priority`, `queue`.
- **`GetIncidentDetailQuery` (`incidents.detail`):** Proyecta incidencia completa + `Equipment` + `Assignee` + `Documents` (con URLs firmadas) + `IncidentHistoryEntry[]` + `IncidentLifecycleNote[]` + `PartRequest[]` vinculadas.
- **`LookupPublicIncidentCommandOrQuery` (`incidents.byCode`, pública):** Aplica rate limit `30/hora` por código normalizado y retorna proyección pública sanitizada (`PublicCode`, `Reference`, `Status`, `Priority`, `EquipmentLabel`, `History` sin notas internas).

---

## 2. Dominio Peticiones de Repuesto (`src/convex/partRequests.ts`, `_partRequests/trash.ts`)

### 2.1 Commands
1. **`CreatePartRequestCommand` (`partRequests.create`, `createRequests`):**
   - Valida líneas (`Quantity >= 1`, `SparePartId` existente), genera `PET-XXXX`; si incluye `IncidentId`, transiciona incidencia vinculada a `WaitingParts` y notifica al técnico asignado.
2. **`ApprovePartRequestCommand` (`partRequests.approve`, `decideRequests`):**
   - Exige `Status ∈ {Pending, MaterialReceived}` y `SparePart.Stock >= Line.Quantity` por línea. Descuenta `Stock`, suma `ReservedStock`, registra `StockMovement` (`RequestReserve`) y graba `RequestDecision`.
3. **`IssuePartRequestLinesCommand` (`partRequests.markIssued`, `issueLines`, `decideRequests`):**
   - Valida entrega total o parcial (`buildDeliveryQuantityMap`), descuenta `ReservedStock`, actualiza `DeliveredQuantity` y si `IsComplete == true` pasa a `Issued` y desbloquea incidencia (`WaitingParts → Repairing`).
4. **`ReturnPartRequestMaterialCommand` (`partRequests.returnMaterial`, `decideRequests`):**
   - Ejecuta `planMaterialReturn`: si `Restock` suma `SparePart.Stock` (`RequestReturn`), si `Damaged` registra `Damage` sin sumar stock; si `RemainingDeliveredUnits == 0` pasa a `Returned`.
5. **`HoldRequestCommand`, `ResumeRequestCommand`, `RequestQuoteCommand`, `RejectRequestCommand`, `RevertApprovalCommand`, `ReplaceRequestLineCommand`, `AssociateIncidentCommand`, `CancelRequestCommand`, `Archive/Trash`:**
   - Todos validan `requestFlow` y registran `RequestDecision` / historial.

### 2.2 Queries Proyectadas
- **`GetPartRequestsQuery` / `GetPartRequestsPaginatedQuery` / `GetPartRequestDetailQuery`:** Proyectan petición + `PartRequestLine[]` (`JOIN SparePart`) + `PartRequestAttachment[]` (URLs firmadas) + `Incident` (`Reference`, `Status`) + `Equipment` (`Name`, `Code`) + `RequestDecision[]`.

---

## 3. Dominio Compras e Inventario (`purchasing.ts`, `spareParts.ts`, `stockMovements.ts`)

### 3.1 Commands
- **Compras (`managePurchasing`):**
  - `RequestPurchaseCommand` (`requestPurchase` / `requestPurchases`): calcula `Missing = Remaining - Stock`, rechaza repuestos `Discontinued`, crea `PurchaseRequest` (`Pending`).
  - `CreatePurchaseOrderCommand` (`createOrder`): agrupa `PurchaseRequest` (`Pending`) del mismo proveedor en `PurchaseOrder` (`OC-XXXX`).
  - `ReceivePurchaseOrderCommand` (`receive`): suma `SparePart.Stock`, registra `StockMovement` (`PurchaseReception`), crea `Reception` (con albarán opcional), actualiza orden (`Partial` / `Completed`) y marca `PartRequest` cubierta como `MaterialReceived`.
  - `ReverseReceptionCommand` (`reverseReception`): verifica `SparePart.Stock >= qtyToReverse`, descuenta stock (`SupplierReturn`), reabre `PurchaseRequest` a `Ordered`.
  - `CancelOrderCommand`, `CancelOrderLineCommand`, `CancelPurchaseRequestCommand`, `RequestRestockCommand`.
- **Inventario (`manageInventory`):**
  - `CreateSparePartCommand`, `UpdateSparePartCommand` (ejecuta `validateReplacementPart` anti-ciclos), `AdjustStockCommand`, `ApplyInventoryCountCommand`, `ReconcileReservedStockCommand`, `DeleteSparePartCommand` (`Restrict` si tiene movimientos/líneas).

### 3.2 Queries Proyectadas
- `GetPurchasingPendingQuery`, `GetPurchaseOrdersQuery` (paginada), `GetReceptionsQuery`, `GetPurchasingHistoryQuery` (11 columnas proyectadas con `JOIN` a proveedor, orden, recepción y repuesto).
- `GetSparePartsQuery` / `GetSparePartsPaginatedQuery` (`viewInventory | lookupCatalog`): calcula disponibilidad neta e incluye compatibilidades sin N+1.
- `GetStockMovementsQuery` (`listByPart`, `listRecent`, `listByKind`).

---

## 4. Dominio Equipos, Mantenimiento, Manuales y Catálogos

- **Equipos (`manageEquipment`):** `CreateEquipmentCommand`, `UpdateEquipmentCommand`, `LoanOutEquipmentCommand`, `ReturnEquipmentLoanCommand`, `DecommissionEquipmentCommand` (registra `EquipmentMovement`), `DeleteEquipmentCommand`.
- **Modelos y Mantenimiento:** CRUD `EquipmentModel` (`EnsureModel`), CRUD `MaintenanceRecord`, `ListEquipmentMovementsQuery`.
- **Manuales (`manuals.ts`):** `GenerateManualUploadUrlCommand`, `VerifyManualPdfProcess` (descarga primeros bytes, verifica firma `%PDF-` y tamaño $\le 25\text{ MB}$), `CreateManualCommand`, `UpdateManualCommand`, `DeleteManualCommand`; Queries `GetManualsQuery` (filtros en cascada `Type`, `Brand`, `Model`, `EquipmentId`/`__none__`, `Kind`) y `GetManualDetailQuery`.
- **Catálogos (`catalogs.ts`):** `ListCatalogsQuery`, `ListPublicCatalogsQuery`, `EnsureCatalogItemCommand`, `UpdateCatalogItemCommand` (propaga renombre normalizado), `MergeCatalogDuplicatesCommand`, `DeleteCatalogItemCommand`.

---

## 5. Dominio Correo, Mensajería, Notificaciones e IA

- **Buzón Zimbra (`mailAccounts.ts`, `mailSync.ts`, `mailBody.ts`, `mailCache.ts`, `mailTagging.ts`, `mailShares.ts`):**
  - `SaveMailAccountCommand` (cifra contraseña/token AES-256-GCM), `TestMailConnectionProcess` (SOAP `AuthRequest`), `StartMailSyncCommand` (crea `BackgroundJob` y adquiere lease `15 min`), `OpenMailMessageProcess` (descarga RFC822, parsea MIME, guarda adjuntos en BlobStorage, aplica política de retención), `AutoTagFolderProcess` (reglas deterministas `MailTagRule` + lote LLM), `ShareMailToEntityCommand` / `CreateIncidentFromMailCommand`.
- **Correo Saliente (`mailSettings.ts`, `mailOutbox.ts`):** `SaveMailSettingsCommand`, `CheckMailRelayProcess`, `SendTestMailProcess`, `RetryMailOutboxCommand`, `DiscardMailOutboxCommand`.
- **Mensajería y Notificaciones (`messages.ts`, `notifications.ts`):** `SendMessageCommand` (`sendMessages`), `MarkThreadReadCommand`, `GetMessagesThreadQuery`, `GetNotificationsQuery`, `MarkNotificationReadCommand`, `MarkAllNotificationsReadCommand`.
- **Búsqueda Global (`search.ts`):** `GlobalSearchQuery` filtrada estrictamente por capacidades RBAC del usuario actual.
- **IA y Memoria RAG (`ai.ts`, `aiMemory.ts`, `aiSettings.ts`):** `SaveAiSettingsCommand`, `TestAiConnectionProcess`, `ExtractEquipmentLabelProcess` (Visión), `AskIncidentsProcess`, `AskWorkshopChatProcess` (con *tool calling* y presupuesto mensual de tokens), `ConfirmProposedPurchaseOrderCommand`, `RebuildWorkshopIndexCommand`, `RebuildMailboxIndexCommand`, `SaveAiFactCommand`, `SearchMemoryHybridProcess` (BM25/Full-Text + coseno vectorial 1024-dim).

---

## 6. Dominio Administración, Auditoría, Respaldo y Seed

- **Usuarios y Permisos (`members.ts`, `permissions.ts`):** `EnsureRoleCommand`, `UpdateProfileCommand`, `SaveSidebarLayoutCommand`, `SaveWorkAlertDismissalCommand`, `CreateUserProcess`, `UpdateUserCommand`, `SetUserRolesCommand`, `SetUserActiveCommand`, `ChangePasswordProcess`, `ResetUserPasswordProcess`, `RevokeUserSessionsCommand`, `SetRolePermissionsCommand`, `CreateRoleCommand`, `UpdateRoleCommand`, `DeleteRoleCommand`.
- **Analítica, Auditoría, Alertas e Informes (`dashboard.ts`, `audit.ts`, `alerts.ts`, `weeklyReport.ts`, `archive.ts`):** `GetDashboardSummaryQuery`, `GetAnalyticsQuery`, `GetSecurityAuditLogsQuery` (paginado de 25 en 25, solo `admin`), `LogLabelPrintCommand`, `PreviewWeeklyReportQuery`, `SendWeeklyReportProcess`, `RunAutoArchiveCommand`.
- **Almacenamiento y Papelera (`reportUploads.ts`, `uploads.ts`, `storageCleanup.ts`, `trash.ts`):** `GeneratePublicUploadUrlCommand` (`30/h`), `AttachPublicReportImageProcess` (magic bytes), `StartStorageCleanupCommand`, `RestoreTrashFileCommand`, `DeleteTrashFileNowCommand`.
- **Respaldo y Reset (`workshopBackup.ts`, `workshopReset.ts`):** `ExportBackupProcess`, `RestoreBackupProcess` (*lease* `30 s` + *dry-run* + snapshot + lotes de `40`), `UndoRestoreProcess`, `ResetWorkshopProcess` (excluye `SecurityAuditLog`).

---

## 7. Endpoints HTTP (`src/convex/http.ts`)

| Ruta | Método | Auth | Contrato |
|---|---|---|---|
| `/healthz` | `GET` | Pública | Sonda de vida sin acceso a BD. Retorna `200 OK` `{ status: "healthy", service: "pulso-taller", version, build, timestamp }`. |
| `/readyz` | `GET` | Pública | Sonda de disponibilidad con comprobación real de BD. Retorna `200 OK` (`ready`) o `503 Service Unavailable` (`unready`). |
| Rutas OIDC / Auth | `GET` / `POST` | Pública / Bearer | Descubrimiento OIDC (`/.well-known/openid-configuration`), login, OTP y callbacks federados. |

---

## 8. Tareas Programadas (22 Crons en `src/convex/crons.ts`)

| # | Cadencia | Horario / Intervalo | Tarea | Responsabilidad Idempotente |
|---|---|---|---|---|
| 1 | Diaria | `03:15 UTC` | `archive.runAutoArchive` | Archiva incidencias cerradas y peticiones decididas anteriores a `afterMonths`. |
| 2 | Diaria | `03:45 UTC` | `reportUploads.warnUnused` | Notifica a coordinadores imágenes públicas abandonadas pendientes de purga. |
| 3 | Diaria | `04:00 UTC` | `reportUploads.sweepUnused` | Mueve a papelera (`TrashFile`) imágenes >24 h sin vincular a `Incident`. |
| 4 | Diaria | `04:30 UTC` | `storageCleanup.sweepOrphanFiles` | Mueve a `TrashFile` blobs huérfanos en almacenamiento (lotes de 100). |
| 5 | Diaria | `04:30 UTC` | `dashboard.rebuildStats` | Reconcilia estadísticas agregadas (en .NET opcional si se usan vistas SQL directas). |
| 6 | Diaria | `04:45 UTC` | `mailCache.sweepExpired` | Purga cuerpos/adjuntos de correo expirados según `CacheRetentionDays`. |
| 7 | Diaria | `05:00 UTC` | `trash.purgeExpired` | Elimina físicamente blobs y registros `TrashFile` caducados (`Kept == false`). |
| 8 | Diaria | `05:15 UTC` | `incidents.purgeExpired` | Purga hasta 100 incidencias en papelera con `PurgeAt < now`. |
| 9 | Diaria | `05:15 UTC` | `mailOutbox.purgeOld` | Elimina correos salientes `Sent` / `Discarded` con >14 días. |
| 10 | Diaria | `05:30 UTC` | `partRequests.purgeExpired` | Purga hasta 100 peticiones en papelera con `PurgeAt < now`. |
| 11 | Diaria | `05:45 UTC` | `publicLookupLimits.purgeExpired` | Limpia ventanas expiradas de rate limit de seguimiento público. |
| 12 | Diaria | `05:50 UTC` | `otpLimits.purgeExpired` | Limpia marcas de cooldown OTP >1 h. |
| 13 | Diaria | `05:55 UTC` | `humanChallenge.purgeExpired` | Limpia nonces anti-replay expirados de retos humanos. |
| 14 | Diaria | `06:00 UTC` | `ai.purgeExpiredUsage` | Limpia ventanas horarias expiradas de cuota de IA. |
| 15 | Diaria | `06:10 UTC` | `mailShares.sweepOrphaned` | Purga contenido de `MailShare` huérfanas con `OrphanPurgeAt <= now`. |
| 16 | Diaria | `06:20 UTC` | `backgroundJobs.purgeOld` | Elimina trabajos finalizados de `BackgroundJob` >7 días. |
| 17 | Diaria | `07:00 UTC` | `weeklyReport.runScheduled` | Genera y envía resumen semanal si coincide con `Weekday` configurado. |
| 18 | Intervalo | `1 min` | `workshopBackup.recoverInterruptedRestore` | Detecta latido `AliveAt > 30 s` en restauraciones interrumpidas y ejecuta rollback automático. |
| 19 | Intervalo | `15 min` | `publicStats.refresh` | Recalcula métricas públicas agregadas para la portada `/`. |
| 20 | Intervalo | `30 min` | `mailTaggingActions.autoTagPendingAccounts` | Autoetiqueta cabeceras de correo pendientes sin descargar cuerpo. |
| 21 | Intervalo | `30 min` | `aiMemory.runAutoSyncCron` | Reconcilia chunks RAG pendientes y genera embeddings de 1024 dims. |
| 22 | Horaria | `:20` | `mailSync.syncDue` | Sincroniza cuentas Zimbra activas (>50 min desde última sync, espaciado 2 s). |
