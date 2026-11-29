# 02 — Modelo de Datos Conceptual y Lógico (`docs/specs2/`)

*Modelo limpio orientado a base de datos relacional (SQL Server / PostgreSQL en C# / .NET) extraído de `src/convex/schema.ts` (líneas 1–2092) y `src/lib/*Flow.ts`. Se eliminan las denormalizaciones accidentales de Convex y se definen tipos estrictos, cardinalidades, políticas de borrado e índices.*

---

## 1. Convenciones de Tipos y Políticas de Integridad

- **Claves Primarias (`Id`):** `Guid` o `string` ULID (`varchar(36)`).
- **Marcas Temporales:** `DateTimeOffset` (UTC en almacenamiento; conversión a zona horaria del taller en presentación).
- **Importes Monetarios y Cantidades:** `decimal(18, 2)` para precios/costes (`UnitPrice`, `Cost`, `EstimatedCost`); `int` para unidades discretas de stock (`Stock`, `ReservedStock`, `MinStock`, `Quantity`, `DeliveredQuantity`, `ReturnedQuantity`, `ReceivedQuantity`).
- **Políticas de Borrado (`OnDelete`):**
  - `Cascade`: entidades hijo sin vida propia (líneas de petición, decisiones, documentos adjuntos, logs de documentos, cabeceras/carpetas/cuerpos de correo de una cuenta).
  - `Restrict`: entidades referenciadas por trazabilidad histórica o contable (equipos con incidencias/mantenimientos, repuestos con movimientos/líneas, roles asignados a usuarios, proveedores con órdenes de compra).
  - `SetNull`: referencias opcionales informativas (modelo de equipo en equipo si se archiva, usuario autor si se anonimiza).

> **Nota sobre Fuente Única de Verdad (Purga de Denormalización):** En el código original (`schema.ts`), campos como `assigneeName`, `workshopAssigneeName`, `partCode`, `partName`, `equipmentCode`, `equipmentName`, `supplier` se copian en tablas secundarias por ausencia de `JOIN` en Convex. En .NET la fuente única de verdad es la clave foránea (`AssigneeId`, `SparePartId`, `EquipmentId`, `SupplierId`) resuelta mediante `JOIN`, **excepto** en instantáneas históricas explícitas (`EquipmentSnapshot` en reparación externa o `Code`/`Name` en líneas de órdenes/recepciones emitidas como documento comercial inmutable).

---

## 2. Enumeraciones y Objetos de Valor (`src/convex/schema.ts:8-312`)

- **`RestorePhase`**: `Saving | Clearing | Inserting | Completed` (`schema.ts:8-13`).
- **`SystemRole`**: `Admin | Manager | Technician | Guest` (`schema.ts:15-20`).
- **`Priority`**: `Urgent | Normal | Low` (`schema.ts:29-40`).
- **`IncidentPriority`**: `Low | Medium | High | Urgent` (`schema.ts:42-55`).
- **`IncidentSeverity`**: `Low | Medium | High | Critical` (`schema.ts:520`).
- **`IncidentStatus`**: `Reported | Assigned | Workshop | WaitingParts | Repairing | ExternalRepair | Resolved | Unresolved` (`schema.ts:74-101`).
- **`RequestStatus`**: `Pending | Approved | Rejected | Issued | OnHold | Returned | Cancelled | PendingSupplierQuote | MaterialReceived` (`schema.ts:57-71, 125-136`).
- **`PurchaseRequestStatus`**: `Pending | Ordered | Received | Cancelled` (`schema.ts:211-226`).
- **`PurchaseOrderStatus`**: `Pending | Partial | Completed | Cancelled` (`schema.ts:237-250`).
- **`DocumentAction`**: `Attached | Edited | Replaced | Removed` (`schema.ts:110-123`).
- **`ExternalQuoteStatus`**: `AwaitingQuote | Accepted | Declined` (`schema.ts:259-263`).
- **`PartLifecycleStatus`**: `Active | LowAvailability | Discontinued` (`schema.ts:375`).
- **`EquipmentOperationalState`**: `Operational | InWorkshop | ExternalRepair | Loaned | Decommissioned` (`schema.ts:440`).
- **`RejectionReason`** (`schema.ts:164-182`): `OutOfScope | NoBudget | Duplicated | IncompatibleModel | PartObsolete | StockPending | IncidentClosed | RequestCancelled | MaterialReturned | MaterialPartiallyReturned | MaterialDelivered | MaterialPartiallyDelivered | PendingExternalQuote | Other`. (`DecisionReason` excluye `MaterialPartiallyReturned`, `schema.ts:297-312`).
- **`EntityLifecycle`**: `Active | Archived | Trashed`.

---

## 3. Entidades Principales y Relaciones (`58` entidades de dominio + Identidad)

### 3.1 Identidad, Usuarios y RBAC
1. **`User`** (`users`, `schema.ts:319-351`): `Id` (PK), `Name?` (`nvarchar(150)`), `Image?` (`nvarchar(500)`), `Email?` (`nvarchar(256)`), `EmailVerificationTime?`, `IsAnonymous` (`bool`), `Position?` (`nvarchar(100)`), `Location?` (`nvarchar(150)`), `Phone?` (`nvarchar(40)`), `Active` (`bool`, default `true`), `AiMailboxExcluded` (`bool`, default `false`), `SidebarWidth?` (`int`), `SidebarCollapsed?` (`bool`), `WorkAlertDismissalJson?` (`{ MarginDays, References[] }`).
   - *Índices:* `IX_User_Email` (único filtrado), `IX_User_Active`.
   - *Relación M:N:* `UserRoleAssignment` (`UserId` FK → `User` Cascade, `RoleId` FK → `Role` Restrict) sustituye al array `roles[]` + campo legado `role` para integridad referencial real.
2. **`Role`** (`roles`, `schema.ts:1053-1062`): `Id` (PK), `Key` (`varchar(64)` único), `Label` (`nvarchar(100)`), `Description` (`nvarchar(500)`), `Kind` (`System | Custom`), `GrantsJson` (`Record<Capability, bool>`), `CreatedAt`, `UpdatedAt`, `UpdatedById?` (FK → `User` SetNull).
   - *Índice:* `UX_Role_Key`.

### 3.2 Catálogos, Equipos y Mantenimiento
3. **`CatalogItem`** (`catalogs`, `schema.ts:1656-1685`): `Id` (PK), `Kind` (`Brand | EquipmentLocation | PartLocation | Location | Supplier | Position | PartCategory | ExternalWorkshop`), `Name` (`nvarchar(150)`), `Normalized` (`nvarchar(150)`), `Address?` (`nvarchar(300)`), `ContactsJson?` (`[{ Name, Phone?, Email? }]`), `Notes?` (`nvarchar(1000)`), `CreatedAt`, `UpdatedAt`.
   - *Índices:* `IX_Catalog_Kind`, `UX_Catalog_Kind_Normalized`.
4. **`EquipmentModel`** (`equipmentModels`, `schema.ts:396-409`): `Id` (PK), `Brand?` (`nvarchar(100)`), `Model` (`nvarchar(120)`), `Name` (`nvarchar(200)`), `Category?` (`nvarchar(100)`), `DefaultMaintenanceIntervalDays?` (`int`), `DefaultSupplier?` (`nvarchar(150)`), `SupplierId?` (FK → `CatalogItem` SetNull), `Description?` (`nvarchar(1000)`), `CreatedAt`, `UpdatedAt`.
   - *Índices:* `IX_EquipmentModel_Model`, `IX_EquipmentModel_Brand`.
5. **`Equipment`** (`equipment`, `schema.ts:412-459`): `Id` (PK), `ModelId?` (FK → `EquipmentModel` SetNull), `Code?` (`varchar(64)` único filtrado), `Brand?`, `Name` (`nvarchar(200)`), `Model` (`nvarchar(120)`), `Location?` (`nvarchar(150)`), `Description?`, `SerialNumber?` (`varchar(120)`), `SupplierId?` (FK → `CatalogItem` SetNull), `PurchaseDate?`, `DecommissionDate?`, `WarrantyEndDate?`, `MaintenanceIntervalDays?` (`int`), `OperationalState` (`EquipmentOperationalState`, default `Operational`), `CurrentLoanJson?` (`{ BorrowerName, Location?, LoanedAt, ExpectedReturnAt?, Notes? }`), `CreatedAt`, `UpdatedAt`.
   - *Índices:* `IX_Equipment_Code`, `IX_Equipment_SerialNumber`, `IX_Equipment_ModelId`, `IX_Equipment_OperationalState`, Full-Text (`Name`, `Model`).
6. **`MaintenanceRecord`** (`maintenanceRecords`, `schema.ts:733-746`): `Id` (PK), `EquipmentId` (FK → `Equipment` Restrict), `Kind` (`Repair | Preventive`), `Title` (`nvarchar(200)`), `Description?`, `PerformedAt`, `Technician?` (`nvarchar(150)`), `RequestId?` (FK → `PartRequest` SetNull), `CreatedAt`, `UpdatedAt`.
   - *Índices:* `IX_Maintenance_EquipmentId`, `IX_Maintenance_PerformedAt`.
7. **`EquipmentMovement`** (`equipmentMovements`, `schema.ts:1547-1569`): `Id` (PK), `EquipmentId` (FK → `Equipment` Restrict), `Kind` (`Created | LocationChange | Decommission | Reactivation | LoanOut | LoanReturn`), `FromLocation?`, `ToLocation?`, `BorrowerName?`, `ExpectedReturnAt?`, `Note?`, `ActorId?` (FK → `User` SetNull), `CreatedAt`.
   - *Índices:* `IX_EquipmentMovement_EquipmentId_CreatedAt`.

### 3.3 Inventario de Repuestos y Movimientos
8. **`SparePart`** (`spareParts`, `schema.ts:354-393`): `Id` (PK), `Code` (`varchar(64)` único), `Name` (`nvarchar(200)`), `Description?`, `Category` (`nvarchar(100)`), `Unit` (`nvarchar(40)`), `Stock` (`int`), `ReservedStock` (`int`, default `0`), `MinStock` (`int`), `Location?`, `SupplierId?` (FK → `CatalogItem` SetNull), `PartNumber?` (`varchar(120)`), `UnitPrice?` (`decimal(18,2)`), `PurchaseUrl?` (`nvarchar(500)`), `LifecycleStatus` (`PartLifecycleStatus`, default `Active`), `ReplacementPartId?` (FK → `SparePart` SetNull), `DiscontinuedNote?`, `CreatedAt`, `UpdatedAt`.
   - *Relaciones M:N normalizadas:* `SparePartEquipmentCompatibility` (`SparePartId`, `EquipmentId` Cascade) y `SparePartModelCompatibility` (`SparePartId`, `EquipmentModelId` Cascade) sustituyen los arrays `compatibleWith[]` y `compatibleModels[]`.
   - *Índices:* `UX_SparePart_Code`, `IX_SparePart_Category`, `IX_SparePart_SupplierId`, Full-Text (`Name`, filtro `Category`).
9. **`StockMovement`** (`stockMovements`, `schema.ts:1516-1544`): `Id` (PK), `SparePartId` (FK → `SparePart` Restrict), `Kind` (`Initial | ManualAdjust | RequestReserve | RequestReturn | PurchaseReception | Damage | SupplierReturn | Loss | InventoryCount | Salvage`), `PreviousStock` (`int`), `Delta` (`int`), `NextStock` (`int`), `Reason?`, `Reference?` (`varchar(64)`), `ActorId?` (FK → `User` SetNull), `CreatedAt`.
   - *Índices:* `IX_StockMovement_SparePartId_CreatedAt`, `IX_StockMovement_Kind`, `IX_StockMovement_Reference`.

### 3.4 Incidencias, Documentos y Notas
10. **`Incident`** (`incidents`, `schema.ts:462-705`): `Id` (PK), `Reference` (`varchar(32)` único), `PublicCode?` (`varchar(16)` único filtrado), `ClientDraftId?` (`varchar(64)` único filtrado), `ReporterName` (`nvarchar(150)`), `ReporterRole?`, `ReporterEmail?` (`nvarchar(256)`), `Location?`, `EquipmentKind?`, `Model?`, `SerialNumber?`, `Description` (`nvarchar(max)`), `ReportedAt`, `Priority` (`IncidentPriority`), `PriorityNote?`, `PriorityChangedAt?`, `Severity?` (`IncidentSeverity`), `Status` (`IncidentStatus`), `EquipmentId?` (FK → `Equipment` Restrict), `AssigneeId?` (FK → `User` SetNull), `WorkshopAssigneeId?` (FK → `User` SetNull), `ExternalRepairJson?` (incluye `EquipmentSnapshot` inmutable, proveedor/taller externo, costes `decimal(18,2)`, RMA, albarán `StorageId`, `QuoteStatus`), `ParentIncidentId?` (FK → `Incident` SetNull), `Notes?`, `ResolvedNote?`, `UserNote?`, `ClosedAt?`, `MaintenanceId?` (FK → `MaintenanceRecord` SetNull), `Lifecycle` (`EntityLifecycle`, default `Active`), `ArchivedAt?`, `ArchivedBy?`, `DeletedAt?`, `DeletedBy?`, `DeletedReason?`, `PurgeAt?`, `EmailedStatus?`, `EmailedAt?`, `EmailError?`, `StaffNotifiedStatus?`, `CreatedAt`, `UpdatedAt`.
    - *Entidades hijas normalizadas:* `IncidentHistoryEntry` (`IncidentId` Cascade), `IncidentLifecycleNote` (`IncidentId` Cascade, con `VersionsJson`, ventana de 15 min) sustituyen arrays embebidos sin límite.
    - *Índices:* `UX_Incident_Reference`, `UX_Incident_PublicCode`, `UX_Incident_ClientDraftId`, `IX_Incident_Lifecycle_Status`, `IX_Incident_Status_AssigneeId`, `IX_Incident_EquipmentId_CreatedAt`, `IX_Incident_PurgeAt`, Full-Text (`Description`).
11. **`IncidentDocument`** (`incidentDocuments`, `schema.ts:1159-1168`): `Id` (PK), `IncidentId` (FK → `Incident` Cascade), `Name`, `StorageId?` (`BlobId`), `Note?`, `Author?`, `CreatedAt`.
12. **`IncidentDocumentLog`** (`incidentDocumentLog`, `schema.ts:1175-1196`): `Id` (PK), `IncidentId` (FK → `Incident` Cascade), `DocumentId` (FK → `IncidentDocument` Cascade), `Action` (`DocumentAction`), `Name`, `PreviousName?`, `ById` (FK → `User` Restrict), `At`.

### 3.5 Peticiones de Repuesto y Compras
13. **`PartRequest`** (`partRequests`, `schema.ts:830-931`): `Id` (PK), `Reference` (`varchar(32)` único), `RequesterName`, `RequesterId?` (FK → `User` SetNull), `RequesterTeam?`, `EquipmentLabel?`, `Priority` (`Priority`), `Status` (`RequestStatus`), `EquipmentId?` (FK → `Equipment` Restrict), `IncidentId?` (FK → `Incident` SetNull), `Description?`, `Notes?`, `DecisionNote?`, `DecisionJson?`, `DecidedBy?`, `DecidedAt?`, `IssuedAt?`, `IssueNote?`, `ReturnedAt?`, `ReturnNote?`, `HoldSinceAt?`, `HoldNote?`, `HeldFrom?`, `CancelledAt?`, `CancelNote?`, `QuoteRequestedAt?`, `Lifecycle` (`EntityLifecycle`), `ArchivedAt?`, `ArchivedBy?`, `DeletedAt?`, `DeletedBy?`, `DeletedReason?`, `PurgeAt?`, `CreatedAt`.
    - *Entidades hijas normalizadas:* `PartRequestLine` (`PartRequestId` Cascade, `SparePartId` Restrict, `Quantity`, `DeliveredQuantity?`, `DeliveredAt?`, `ReturnedQuantity?`, `ReturnedAt?`) y `PartRequestAttachment` (`PartRequestId` Cascade, `StorageId`, `Name`, `Kind`).
    - *Índices:* `UX_PartRequest_Reference`, `IX_PartRequest_Lifecycle_Status`, `IX_PartRequest_IncidentId`, `IX_PartRequest_EquipmentId`, `IX_PartRequest_RequesterId`, `IX_PartRequest_PurgeAt`.
14. **`RequestDecision`** (`requestDecisions`, `schema.ts:937-943`): `Id` (PK), `RequestId` (FK → `PartRequest` Cascade), `By`, `Note?`, `DecisionJson?`, `At`.
15. **`PurchaseRequest`** (`purchaseRequests`, `schema.ts:950-989`): `Id` (PK), `Reference` (`varchar(32)` único), `RequestId?` (FK → `PartRequest` SetNull), `SparePartId` (FK → `SparePart` Restrict), `Code`, `Name`, `Unit`, `Quantity` (`int`), `Supplier`, `SupplierId?` (FK → `CatalogItem` Restrict), `Status` (`PurchaseRequestStatus`), `Reason` (`NoStock | NewPart | MinStock | Other`), `Notes?`, `OrderId?` (FK → `PurchaseOrder` SetNull), `RequestedAt`, `RequestedBy`, `OrderedAt?`, `ReceivedAt?`, `CancelledAt?`, `CancelNote?`, `CreatedAt`.
16. **`PurchaseOrder`** (`purchaseOrders`, `schema.ts:995-1027`): `Id` (PK), `Reference` (`varchar(32)` único), `Supplier`, `SupplierId?` (FK → `CatalogItem` Restrict), `Status` (`PurchaseOrderStatus`), `OrderedAt`, `OrderedBy`, `SolicitudeCode?`, `Notes?`, `CompletedAt?`, `CancelledAt?`, `CancelNote?`, `CreatedAt`, `UpdatedAt`.
    - *Hija normalizada:* `PurchaseOrderLine` (`PurchaseOrderId` Cascade, `PurchaseRequestId` Restrict, `RequestId?`, `SparePartId` Restrict, `Code`, `Name`, `Unit`, `Quantity`, `ReceivedQuantity`, `Note?`).
17. **`Reception`** (`receptions`, `schema.ts:1033-1048`): `Id` (PK), `OrderId` (FK → `PurchaseOrder` Restrict), `OrderReference`, `Supplier`, `SupplierId?` (FK → `CatalogItem` Restrict), `LinesJson` (`ReceptionLine[]`), `DeliveryNoteJson?` (`{ StorageId, Name, Kind }`), `Note?`, `ReceivedBy`, `ReceivedAt`, `ReversedAt?`, `ReversedBy?`, `ReversalNote?`.

### 3.6 Manuales, Mensajería, Notificaciones y Buzón Zimbra
18. **`Manual`** (`manuals`, `schema.ts:759-827`): `Id` (PK), `Title` (`nvarchar(250)`), `Kind` (`File | Note`), `Type`, `Brand?`, `Model?`, `ModelId?` (FK → `EquipmentModel` SetNull), `EquipmentId?` (FK → `Equipment` SetNull), `StorageId?`, `FileName?`, `ContentType?`, `Size?` (`long`), `Notes?`, `AuthorId?` (FK → `User` SetNull), `HistoryJson?`, `CreatedAt`, `UpdatedAt`. Full-Text (`Title`, filtro `Type`).
19. **`Notification`** (`notifications`, `schema.ts:708-716`): `Id` (PK), `UserId` (FK → `User` Cascade), `Text`, `Read` (`bool`), `IncidentId?` (FK → `Incident` SetNull), `CreatedAt`. Índice: `IX_Notification_UserId_Read`.
20. **`Message`** (`messages`, `schema.ts:719-730`): `Id` (PK), `SenderId` (FK → `User` Restrict), `RecipientId` (FK → `User` Restrict), `Text`, `Read` (`bool`), `ReadAt?`, `CreatedAt`.
21. **`MailAccount`** (`mailAccounts`, `schema.ts:1690-1718`): `Id` (PK), `UserId` (FK → `User` Cascade), `Email`, `ServerUrl`, `EncryptedPassword?`, `PasswordHint?`, `EncryptedAuthToken?`, `TokenExpiresAt?`, `Status` (`Disconnected | Connected | ReauthRequired | Error`), `Enabled`, `CacheLimitBytes`, `CacheRetentionDays`, `CacheBytes`, `CacheBodyBytes`, `CacheAttachmentBytes`, `LastSyncAt?`, `LastSyncOkAt?`, `SyncLeaseUntil?`, `LastSyncError?`, `CreatedAt`, `UpdatedAt`.
22. **`MailFolder`** (`mailFolders`, `schema.ts:1722-1743`): `Id` (PK), `UserId` (FK → `User` Cascade), `AccountId` (FK → `MailAccount` Cascade), `RemoteId`, `ParentRemoteId?`, `Name`, `Path`, `Kind?`, `IsMail`, `SyncEnabled`, `Unread`, `Total`, `Size`, `SyncToken?`, `LastSyncAt?`, `LastError?`, `SortOrder`, `Hidden?`.
23. **`MailHeader`** (`mailHeaders`, `schema.ts:1749-1791`): `Id` (PK), `UserId` (FK → `User` Cascade), `AccountId` (FK → `MailAccount` Cascade), `FolderRemoteId`, `MessageId`, `ConversationId?`, `Subject`, `FromName`, `FromAddress`, `ToSummary?`, `Date`, `Size`, `Flags`, `HasAttachments`, `Snippet`, `BodyState` (`None | Cached | TooLarge | Error`), `CachedAt?`, `LastOpenedAt?`, `CachedBytes?`, `DeletedRemoteAt?`, `TagsJson?`, `TagSource?`, `TagConfidence?`, `TagReason?`, `TaggedAt?`.
24. **`MailBody`** (`mailBodies`, `schema.ts:1796-1808`): `Id` (PK), `UserId` (FK → `User` Cascade), `AccountId` (FK → `MailAccount` Cascade), `MessageId`, `Text`, `TextTruncated`, `Html?`, `HtmlTruncated`, `BodyBytes`, `ParsedAt`.
25. **`MailAttachment`** (`mailAttachments`, `schema.ts:1923-1937`): `Id` (PK), `UserId` (FK → `User` Cascade), `AccountId` (FK → `MailAccount` Cascade), `MessageId`, `PartIndex`, `Filename?`, `ContentType`, `Size`, `ContentId?`, `Inline`, `StorageId`, `CreatedAt`.
26. **`MailTagRule`** (`mailTagRules`, `schema.ts:1811-1838`): `Id` (PK), `UserId` (FK → `User` Cascade), `Name`, `Enabled`, `Priority`, `MatchMode` (`All | Any`), `ConditionsJson`, `TagsJson`, `CreatedAt`, `UpdatedAt`.
27. **`MailShare`** (`mailShares`, `schema.ts:1845-1919`): `Id` (PK), `SourceMessageId?`, `SourceEmail?`, `DestinationType` (`Incident | Request | Equipment | Manual | PurchaseOrder | PurchaseRequest`), `DestinationId`, `DestinationReference?`, `Mode` (`Summary | Original`), `Subject?`, `FromName?`, `FromAddress?`, `SentAt`, `Summary?`, `BodyText?`, `BodyHtml?`, `BodyTruncated?`, `EmlStorageId?`, `EmlFileName?`, `EmlSize?`, `AttachmentsJson?`, `SharedById` (FK → `User` Restrict), `SharedAt`, `ClientShareId?`, `CreatedDestination?`, `DestinationDeletedAt?`, `OrphanPurgeAt?`, `ContentPurgedAt?`, `ContentPurgedBy?`, `PurgeReason?`, `BackupRestored?`.

### 3.7 Configuración, Límites, Correo Saliente, Almacenamiento, IA, Auditoría y Sistema
28. **`AppSetting`** (`appSettings`, `key`, `seeded`).
29. **`WorkshopSetting`** (`workshopSettings`, `section`, `payload`, `updatedAt`).
30. **`ReferenceCounter`** (`referenceCounters`, `kind` PK/único, `last`).
31. **`PublicLookupLimit`** (`publicLookupLimits`, `code`, `windowStart`, `count`).
32. **`OtpSendLimit`** (`otpSendLimits`, `email`, `lastSentAt`).
33. **`PublicChallengeUsed`** (`publicChallengeUsed`, `key`, `expiresAt`).
34. **`PublicStat`** (`publicStats`, `key`, `equipment`, `spareParts`, `openIncidents`, `closedLastMonth`, `meanResolutionMinutes?`, `computedAt`).
35. **`ReportUpload`** (`reportUploads`, `ticket`, `storageId?`, `createdAt`, `claimedAt?`).
36. **`StorageCleanupRun`** (`storageCleanupRuns`, `pass`, `ranAt`, `files`, `bytes`, `tickets?`, `unreadable?`, `runBy`).
37. **`ReportUploadPurge`** (`reportUploadPurges`, `runBy`, `ranAt`, `imagesJson`, `ticketsJson`, `bytes`).
38. **`TrashFile`** (`trashFiles`, `storageId`, `contentType?`, `size`, `pass`, `runBy`, `removedAt`, `purgeAt`, `ticket?`, `kept`, `keptAt?`).
39. **`StorageSetting`** (`storageSettings`, `key`, `trashRetentionDays`, `updatedAt`, `updatedBy?`).
40. **`AlertSetting`** (`alertSettings`, `key`, `days`, `roleKeys`, `updatedAt`, `updatedBy?`).
41. **`AuditAlertSetting`** (`auditAlertSettings`, `key`, `roleKeys`, `updatedAt`, `updatedBy?`).
42. **`ReportSetting`** (`reportSettings`, `key`, `enabled`, `weekday`, `roleKeys`, `lastSentAt?`, `lastSentTo?`, `updatedAt`, `updatedBy?`).
43. **`WeeklyReport`** (`weeklyReports`, `key`, `from`, `to`, `subject`, `text`, `status`, `recipients`, `summaryJson`, `error?`, `sentAt?`, `createdAt`).
44. **`ArchiveSetting`** (`archiveSettings`, `key`, `enabled`, `afterMonths`, `lastRunAt?`, `lastRunArchived?`, `updatedAt`, `updatedBy?`).
45. **`MailSetting`** (`mailSettings`, `key`, `provider`, `enabled`, `fromName`, `fromEmail`, `replyTo?`, `bcc?`, `incidentRoles?`, `domain?`, `relayUrl?`, `smtpUser?`, `encryptedApiKey?`, `apiKeyHint?`, `encryptedRelayToken?`, `relayTokenHint?`, `updatedAt`, `updatedBy?`, `lastTestAt?`, `lastTestTo?`, `lastTestOk?`, `lastTestError?`).
46. **`MailLog`** (`mailLog`, `at`, `what`, `origin`, `provider`, `to`, `bcc`, `subject`, `ok`, `error?`, `relatedId?`).
47. **`MailSandbox`** (`mailSandbox`, `at`, `what`, `origin`, `from`, `to`, `bcc`, `replyTo?`, `subject`, `text`, `html`, `relatedId?`).
48. **`MailOutbox`** (`mailOutbox`, `what`, `origin`, `relatedId?`, `to`, `subject`, `text`, `html`, `status`, `attempts`, `maxAttempts`, `nextRetryAt?`, `lastError?`, `lastAttemptAt`, `createdAt`).
49. **`AiSetting`** (`aiSettings`, configuración LLM/Embeddings cifrada, flags por tarea `labelScanner`, `incidentQa`, `workshopChat`, `mailTriage`, `rateLimitPerHour`, `monthlyTokenBudget`, `allowedRoles`, `enabledModules`, `taskParams`).
50. **`AiUsageLimit`** (`aiUsageLimits`, `userId`, `windowStart`, `count`).
51. **`AiUsageLog`** (`aiUsageLog`, `userId?`, `userName`, `task`, `model`, `promptTokens`, `completionTokens`, `totalTokens`, `durationMs`, `ok`, `errorMessage?`, `createdAt`).
52. **`AiKnowledgeChunk`** (`aiKnowledgeChunks`, `scope` `shared|mailbox`, `ownerUserId?`, `module`, `entityId`, `reference`, `title`, `compactText`, `tags`, `updatedAt`, `embedding?` vector 1024-dim). Índices: `search_text` + `vectorIndex` (`1024` dims, filtro `scope`, `module`, `ownerUserId`).
53. **`AiMemoryFact`** (`aiMemoryFacts`, `title`, `fact`, `module`, `sourceRef?`, `active`, `createdBy`, `createdAt`).
54. **`SecurityAuditLog`** (`securityAuditLog`, `actorId?`, `actorEmail?`, `action`, `target`, `metadataJson?`, `at`). **Inmutable** (sin `UPDATE` ni `DELETE`).
55. **`WorkshopRestoreSnapshot`** (`workshopRestoreSnapshots`, `batch`, `seq`, `payload`, `savedBy`, `savedAt`, `aliveAt?`, `complete?`, `chunkCount?`, `checksum?`, `appliedAt?`, `appliedRecords?`, `phase?`, `processedRecords?`, `totalRecords?`, `undoUntil?`, `finishedAt?`).
56. **`WorkshopMaintenance`** (`workshopMaintenance`, `key="maintenance"`, `kind` `restore|reset`, `ownerId`, `token`, `batch?`, `acquiredAt`, `aliveAt`).
57. **`BackgroundJob`** (`backgroundJobs`, `userId`, `type`, `title`, `status`, `processed`, `total?`, `detail?`, `error?`, `dedupeKey?`, `resultStorageId?`, `createdAt`, `updatedAt`, `finishedAt?`).
58. **`DashboardStats`** (`dashboardStats`, *denormalización accidental en Convex* — en .NET calcular mediante consultas SQL agregadas o caché con invalidación controlada).

---

## 4. Máquinas de Estado

### 4.1 Incidencias (`src/lib/incidentFlow.ts:72-115`)
| Transición | Estados Origen Permitidos | Estado Destino |
|---|---|---|
| `Assign` | `Reported`, `Assigned` | `Assigned` |
| `SelfAssign` | `Reported` | `Assigned` |
| `VerifyOnsite` | `Assigned`, `Repairing` | `Resolved` |
| `VerifyWorkshop` | `Assigned`, `Repairing` | `Workshop` |
| `VerifyUnresolved` | `Assigned`, `Repairing` | `Unresolved` |
| `ReassignWorkshop` | `Workshop`, `WaitingParts`, `Repairing` | *(mantiene estado)* |
| `WaitParts` | `Assigned`, `Workshop`, `Repairing` | `WaitingParts` |
| `PartsArrived` | `WaitingParts` | `Repairing` |
| `PartsSettledOnsite` | `WaitingParts` | `Assigned` |
| `PartsSettledWorkshop` | `WaitingParts` | `Workshop` |
| `SendExternal` | `Assigned`, `Workshop`, `Repairing` | `ExternalRepair` |
| `ReturnExternal` | `ExternalRepair` | `Workshop` |
| `CloseResolved` | `Workshop`, `Repairing`, `ExternalRepair` | `Resolved` |
| `CloseUnresolved` | `Workshop`, `Repairing`, `ExternalRepair` | `Unresolved` |
| `Reopen` | `Resolved`, `Unresolved` | `Workshop` |

*Toda transición fuera de esta tabla está prohibida.*

### 4.2 Peticiones de Repuesto (`src/lib/requestFlow.ts:63-83`)
| Transición | Estados Origen Permitidos | Estado Destino |
|---|---|---|
| `Approve` | `Pending`, `MaterialReceived` | `Approved` |
| `Reject` | `Pending` | `Rejected` |
| `Hold` | `Pending`, `Approved`, `PendingSupplierQuote` | `OnHold` |
| `Resume` | `OnHold` | `HeldFrom ?? Pending` |
| `Issue` | `Approved` | `Issued` |
| `ReturnMaterial` | `Issued` | `Returned` |
| `Cancel` | `Pending`, `OnHold`, `PendingSupplierQuote` | `Cancelled` |
| `RequestQuote` | `Pending`, `OnHold` | `PendingSupplierQuote` |
| `ReceiveMaterial` | `Pending`, `OnHold`, `PendingSupplierQuote` | `MaterialReceived` |
| `RevertApproval` | `Approved` | `Pending` |

### 4.3 Compras (`src/lib/purchaseFlow.ts:48-84`)
- **Peticiones de Compra:** `Order`: `Pending → Ordered` · `Unorder`: `Ordered → Pending` · `Cancel`: `Pending → Cancelled` · `Receive`: `Ordered | Pending → Received`.
- **Órdenes de Compra:** `Receive`: `Pending | Partial → Partial | Completed` · `Cancel`: `Pending | Partial → Cancelled`.
