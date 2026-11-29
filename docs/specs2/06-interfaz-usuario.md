# 06 — Especificación de Interfaz de Usuario (`docs/specs2/`)

*Mapa completo de rutas, guardas por rol, inventario pantalla por pantalla, formularios con dependencias dinámicas y Command asociado, tablas con Query asociada y persistencia local del cliente.*

---

## 1. Mapa de Rutas y Guardas de Acceso (`src/main.tsx:112-131`)

| Ruta | Vista | Guarda de Acceso | Parámetros / Query |
|---|---|---|---|
| `/` | Portada (`Landing`, `src/pages/Landing.tsx:12-27`) | Pública | Anclas `#taller`, `#avisar`, `#seguimiento` |
| `/auth` | Autenticación (`AuthPage`, `src/pages/Auth.tsx:9-67`) | Pública (redirige a `/dashboard` tras login) | — |
| `/reportar` | Reporte Público (`ReportIncident`, `src/pages/ReportIncident.tsx:10-61`) | Pública | — |
| `/seguimiento` y `/seguimiento/:codigo` | Seguimiento Público (`FollowIncident`, `src/pages/FollowIncident.tsx:27-92`) | Pública | `:codigo`, `?codigo=`, `?code=` |
| `/dashboard` | Panel Operativo (`Dashboard`, `src/pages/Dashboard.tsx:38-440`) | Autenticado (`RequireAuth`) + políticas por pestaña (`TAB_ACCESS_POLICY`) | `?tab=`, `?equipo=`, `?repuesto=` |
| `*` | No Encontrado (`NotFound`, `src/pages/NotFound.tsx:5-37`) | Pública | — |

### 1.1 Shell del Dashboard y Estados Globales
- **Estructura:** Barra lateral fija redimensionable (`208..520 px`, máx. `40%` viewport, defecto `296 px`) y colapsable (`DashboardSidebar`), cabecera (`DashboardHeader`), cabecera de página (`PageHeader`), aviso operativo descartable (`WorkAlertNotice`), tarjetas KPI (`DashboardStats`), área de pestaña protegida por límite de error (`ModuleErrorBoundary`), navegación móvil inferior (`MobileBottomNav`).
- **Estados visuales del shell:**
  - *Cargando:* `DashboardViewSkeleton`, `DashboardTabSkeleton`.
  - *Cuenta desactivada (`Active == false`):* `DashboardInactiveNotice`.
  - *Invitado (`guest`):* `DashboardGuestNotice`.
  - *Taller vacío / modo inicio:* `DashboardEmptyNotice`.
- **Modales globales:** `WeeklyReportDialog`, `AiResultsDialog`, `KeyboardShortcutsDialog`, `BarcodeScannerModal`, `WorkshopAiChatProvider`.

---

## 2. Formularios Públicos y Privados (Campos, Validaciones y Commands)

### 2.1 Reporte Público (`/reportar`, `useReportIncidentState.ts`, `helpers.ts:30-85`)
- **Campos y valores iniciales:** `ReporterName` (`""`), `ReporterRole` (`""`), `ReporterEmail` (`""`), `Location` (selector de catálogo `ListPublicCatalogsQuery`), `EquipmentKind`, `Model` (catálogo `equipment.uniqueModels`), `SerialNumber`, `Priority` (`"normal"`), `Description` (`""`), `ReportedAt` (fecha/hora actual), adjuntos fotográficos (`ImageTickets[]`), campo trampa oculto `website` (`""`) y reto humano (`Turnstile` o `PoW`).
- **Validaciones:** `ReporterName` obligatorio; `ReporterEmail` válido (`looksLikeEmail`); `Description.Length >= 10`; `ReportedAt` obligatorio.
- **Dependencias dinámicas (regla de presentación):** Si falla el envío por desconexión, persiste borrador en `offlineDrafts` y al recuperar conexión ofrece envío por lotes.
- **Command asociado:** `GeneratePublicUploadUrlCommand` + `AttachPublicReportImageProcess` (por foto) → `ReportPublicIncidentCommand` (`report` o `reportBatch`).

### 2.2 Autenticación (`/auth`, `AuthPage`)
- **Modo Contraseña (`PasswordAuthForm`):** `Email`, `Password` (mín. `8` caracteres), selector `SignIn` / `SignUp`.
- **Modo OTP (`OtpEmailForm`):** Paso 1 `Email` (envía código 6 dígitos, cooldown `30 s`); Paso 2 `Code` (6 dígitos, validez `300 s`).

### 2.3 Seguimiento Público (`/seguimiento/:codigo`, `IncidentLookup`)
- **Campo:** `Code` (normalizado eliminando espacios/guiones y pasando a mayúsculas).
- **Regla reactiva:** Al detectar caracteres confusables (`0`, `O`, `1`, `I`) muestra advertencia no bloqueante; gestiona estados: cargando (esqueleto), rate-limit/error de red, no encontrado y tarjeta `TrackingCard` sanitizada.
- **Operación asociada:** `LookupPublicIncidentCommandOrQuery`.

---

## 3. Inventario de las 15 Pestañas del Dashboard (`NavId`, `TAB_ACCESS_POLICY`)

| # | `NavId` | Acceso | Query Principal | Tablas / Listados / Filtros / Ordenación | Formularios, Modales y Commands |
|---|---|---|---|---|---|
| 1 | `analytics` | `!isGuest` | `GetAnalyticsQuery` | Lentes (`my_day`, `workshop`, `inventory_purchasing`, `system`), periodo (`7d`, `30d`, `90d`, `Todo`). | `BackgroundJobsLogDialog` (`GetBackgroundJobsQuery`). |
| 2 | `incidents` | `can("viewIncidents")` | `GetIncidentsPaginatedQuery`, `GetIncidentDetailQuery` | **Lista:** selección múltiple para archivo. **Filtros:** `INCIDENT_FILTERS` (estado), `mineOnly`, `priority`, búsqueda texto. **Orden:** `recent`, `oldest`, `updatedRecent`, `updatedOldest`, `priority`, `queue`. | `IncidentDetailSheet`, `VerifyDialog` (`VerifyIncidentCommand`), `CloseDialog` (`CloseIncidentCommand`), `AssignDialog` (`AssignIncidentCommand`), `IncidentRequestDialog` (`CreatePartRequestCommand`), `SendToExternalDialog` / `ReceiveFromExternalDialog`, `WithdrawIncidentDialog`, `ChangePriorityDialog`, `IncidentEquipmentModals`, `IncidentAiAssistantDialog` (`AskIncidentsProcess`), `IncidentReportsDialog`. |
| 3 | `requests` | `can("viewRequests")` | `GetPartRequestsPaginatedQuery`, `GetPartRequestDetailQuery` | **Filtros:** 10 estados (`FILTERS`), `equipmentFilter`, `mineOnly`, búsqueda texto. **Orden:** `recent`, `oldest`, `queue`. | `RequestDetailSheet`, `NewRequestDialog` (`CreatePartRequestCommand`), `DecisionDialog` (modos `approve\|reject\|issue\|hold\|return\|cancel`), `AssociateDialog`, `RequestWithdrawDialog`, `ReplaceLineDialog`, `ReturnMaterialDialog`, `RevertApprovalDialog`. |
| 4 | `purchasing` | `canSeePurchasing` | `GetPurchasingPendingQuery`, `GetPurchaseOrdersQuery`, `GetReceptionsQuery`, `GetPurchasingHistoryQuery` | **4 sub-pestañas:** `pending`, `orders`, `movements`, `history`. **Historial:** 11 columnas ordenables, selección de celdas, exportación TSV/CSV, `HistoryFilterDrawer`. | `CreateOrderDialog` (`CreatePurchaseOrderCommand`), `OrderSheet` (incluye retirada de línea `CancelOrderLineCommand`), `ReceiveDialog` (`ReceivePurchaseOrderCommand`), `CancelOrderDialog` (`CancelOrderCommand`). |
| 5 | `inventory` | `can("viewInventory")` | `GetSparePartsPaginatedQuery`, `GetStockMovementsQuery` | **Tabla virtualizada:** columnas `part`, `category`, `location`, `stock`, `minStock`, `price`, `actions`. Paginación (`TablePagination`). | `PartFormDialog` (`Create/UpdateSparePartCommand`), `StockDialog` (`AdjustStockCommand`), `InventoryDeleteDialog`, `PrintLabelDialog` / `PrintBatchLabelsDialog` (`LogLabelPrintCommand`), `PartDetailSheet`, `StockMovementsDialog`, `InventoryCountDialog` (`ApplyInventoryCountCommand`). |
| 6 | `equipment` | `can("viewEquipment")` | `GetEquipmentListQuery`, `GetEquipmentRelatedSummaryQuery` | **Tabla virtualizada** + paginación. **Filtros:** búsqueda, `operationalFilter`, `locationFilter`, `reviewFilter`, `hideDecommissioned`. | `EquipmentDetailSheet`, `EquipmentFormDialog`, `DeleteEquipmentDialog`, `MaintenanceDialog`, `EquipmentLoanDialog`, `DecommissionEquipmentDialog`, `ManualDetailSheet`/`FormDialog`/`DeleteDialog`, `PrintLabelDialog`/`Batch`. |
| 7 | `manuals` | `can("viewManuals") && !isGuest` | `GetManualsQuery`, `GetManualDetailQuery` | **Tabla virtualizada.** **Filtros en cascada:** `search`, `type`, `brand` *(regla: al cambiar `brand`, reiniciar `model`)*, `model`, `equipmentFilter` (`__none__` = sin equipo), `kind` (`all\|file\|note\|mine`). | `ManualDetailSheet`, `ManualFormDialog` (`VerifyManualPdfProcess` + `Create/UpdateManualCommand`), `ManualDeleteDialog`. |
| 8 | `archive` | `can("viewIncidents") \|\| can("viewRequests")` | Queries de archivo/papelera de incidencias y peticiones | Sub-pestañas incidencias/peticiones/papelera, rango de fechas, exportación CSV. | `BulkArchiveCard` (`ArchiveClosedBefore` / `ArchiveDecidedBefore`), `ArchiveDetailHost` (solo lectura). |
| 9 | `mailbox` | `!isGuest && can("viewMailbox")` | `GetMailHeadersQuery` (paginación servidor), `GetMailAccountQuery` | Panel dividido redimensionable (`MailboxSidebar`, `MessageList`, `MessageViewer`; móvil alterna con `mobilePane`). Atajos `j`/`k`/`Escape`/`/`. | `Sheet` con `<MailboxCard />` (`SaveMailAccountCommand`, `StartMailSyncCommand`), `OpenMailMessageProcess`, `ShareMailToEntityCommand`, `CreateIncidentFromMailCommand`, `AutoTagFolderProcess`. |
| 10 | `audit` | `adminOk && can("viewAudit")` | `GetDocumentAuditQuery`, `GetSecurityAuditLogsQuery` (paginado de `25` en `25`) | **Sub-pestañas:** `documents` (`AuditFiltersCard`, `AuditGroupSection`) y `security` (`SecurityAuditPanel`, exportación CSV). | `IncidentDetailSheet`, `SecurityEventDetailSheet`. |
| 11 | `users` | `adminOk && can("manageUsers")` | `GetMembersListQuery` | `UsersTable` con estado activo, roles, posición y ubicación. | `UserDetailSheet`, `CreateUserDialog` (`CreateUserProcess`), `EditUserDialog` (`UpdateUserCommand`, `SetUserRolesCommand`), `DeactivateDialog` (`SetUserActiveCommand`), `ResetPasswordDialog` (`ResetUserPasswordProcess`). |
| 12 | `permissions` | `adminOk && can("configurePermissions")` | `GetRolesListQuery`, `GetCapabilitiesQuery` | `PermissionsTable` (matriz `21` capacidades × roles con interruptores; capacidades `locked` deshabilitadas para no-admin). Guarda de cambios sin guardar (`dirty`). | `RoleDialog` (`Create/UpdateRoleCommand`), `DeleteRoleDialog` (`DeleteRoleCommand`), `SaveManyRolePermissionsCommand`. |
| 13 | `settings` | `manageIncidents \|\| decideRequests \|\| (adminOk && viewAudit)` | Queries de configuración por sección | **8 sub-pestañas:** `catalogs`, `models`, `alerts`, `storage`, `mail`, `mailbox`, `ai`, `data`. | `WorkshopBackupSection` (`ExportBackupProcess`, `RestoreBackupProcess`, `UndoRestoreProcess`), `WorkshopResetDialog` (`ResetWorkshopProcess`), pruebas de conexión SMTP/Zimbra/IA. |
| 14 | `profile` | Usuario activo | `GetCurrentUserQuery`, `GetMemberSummaryQuery` | Tarjetas de cabecera, estadísticas propias, incidencias y peticiones recientes, permisos efectivos. | `EditProfileDialog` (`UpdateProfileCommand`), `ChangePasswordDialog` (`ChangePasswordProcess`). |
| 15 | `machines` | Desde `KeyboardShortcutsDialog` / `PermissionsView` | `GetEquipmentListQuery` | Vista rápida de equipos/máquinas. | Navegación directa a ficha de equipo. |

---

## 4. Persistencia Local del Cliente (`localStorage` y URL)

| Clave | Tipo / Valores | Defecto | Sincronización |
|---|---|---|---|
| `"pulso:queue-density"` | `"compact"` \| `"comfortable"` | `"compact"` | Solo cliente |
| `"pulso:table-sort:<tableKey>:<userId\|anonimo>"` | `{ key, direction }` JSON | Orden base de tabla | Solo cliente (`inventory`, `equipment`, `manuals`, `users`) |
| `"theme"` | `"light"` \| `"dark"` \| `"system"` | `"system"` | Solo cliente |
| `"pulso:sidebar-width"` | `208..520` (tope `40%` viewport) | `296` | Sincronizada con `SaveSidebarLayoutCommand` |
| `"pulso:sidebar-collapsed"` | `"1"` \| `"0"` | `"0"` | Sincronizada con `SaveSidebarLayoutCommand` |
| `"pulso:analytics-lens"` | `"my_day"` \| `"workshop"` \| `"inventory_purchasing"` \| `"system"` | `"workshop"` | Solo cliente |
| `"pulso:work-alert-dismissed"` | Referencias/margen descartados | Vacío | Sincronizada con `SaveWorkAlertDismissalCommand` |
| `"pulso:empezar-vacio"` | Bandera booleana | Inactivo | Solo cliente |
| `"pulso-ai-chat-history-v1"` | Array JSON mensajes chat IA | `[]` | Solo cliente |
| Borradores offline (`src/lib/offlineDrafts.ts`) | Array de reportes pendientes | `[]` | Solo cliente hasta envío por lotes |
