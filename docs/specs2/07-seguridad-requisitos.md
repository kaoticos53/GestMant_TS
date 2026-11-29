# 07 — Seguridad, Aislamiento, Auditoría y Requisitos No Funcionales (`docs/specs2/`)

*Especificación completa de autenticación, gestión de sesiones, aislamiento multi-usuario/rol, validación profunda de archivos, cifrado, límites anti-abuso y política de errores para C# / .NET.*

---

## 1. Flujo de Autenticación, Sesiones y Resolución de Identidad

1. **Proveedores (`src/convex/auth.ts:9-13`, `src/convex/auth.config.ts:11-33`):**
   - **Contraseña:** correo + contraseña (mínimo `8` caracteres).
   - **OTP por correo (`src/convex/auth/emailOtp.ts`):** código de `6` dígitos generado mediante CSPRNG, validez `300 s`, *cooldown* de `30 s` por dirección (`OtpSendLimit`), envío HTTP con timeout `10,000 ms`.
   - **Anónimo (`guest`):** sesión restringida sin capacidades operativas.
   - **JWT:** OIDC propio (`CONVEX_SITE_URL`, `applicationID: "convex"`) y JWT `RS256` federado (`VLY_CONVEX_AUTH_ISSUER`, JWKS remoto, `applicationID: "vly-convex"`).
2. **Primer Acceso y Asignación Inicial (`members.ensureRole`, `src/convex/members.ts:100-143`):**
   - Si no hay sesión o `Active == false`, rechaza.
   - Si `IsAnonymous == true`, asigna `"guest"`.
   - Si es usuario nuevo autenticado sin roles previos: asigna `"admin"` cuando `Email` (normalizado en minúsculas) coincide con `INITIAL_ADMIN_EMAIL` o cuando no existe ningún `"admin"` previo en el sistema; en otro caso asigna `DEFAULT_ROLE` (`"technician"`).
3. **Gestión de Sesiones:**
   - Al cambiar contraseña o desactivar cuenta (`SetUserActiveCommand`, `ChangePasswordProcess`, `RevokeUserSessionsCommand`), el servidor revoca inmediatamente todas las sesiones y *refresh tokens* activos del usuario y registra el evento en `SecurityAuditLog`.
4. **Resolución Transversal:**
   - En **Queries** (`memberOrNull`): usuarios anónimos o inactivos reciben `null` o lista vacía.
   - En **Commands** (`secureMutation`): exige usuario autenticado activo no anónimo, capacidad RBAC positiva, regla de propiedad del recurso y ausencia de bloqueo en `WorkshopMaintenance`.

---

## 2. Aislamiento de Datos entre Usuarios y Roles

- **Buzón personal (`MailAccount`, `MailFolder`, `MailHeader`, `MailBody`, `MailAttachment`, `MailTagRule`):** aislamiento estricto por `UserId == CurrentUser.Id` (`requireMailboxMember`). Ningún rol (ni siquiera `admin`) puede leer el buzón privado de otro usuario salvo los mensajes explícitamente compartidos en `MailShare`.
- **Memoria RAG (`AiKnowledgeChunk`):**
  - Los fragmentos con `Scope = Mailbox` se filtran obligatoriamente en base de datos/vectorial por `OwnerUserId == CurrentUser.Id`.
  - Los fragmentos con `Scope = Shared` se filtran por los módulos habilitados para las capacidades RBAC del actor.
- **Consultas públicas (`/seguimiento/:codigo`):** proyección estrictamente sanitizada sin notas internas (`IncidentLifecycleNote`), sin correos de reportantes ni nombres de técnicos internos.

---

## 3. Límites de Archivos, Extensiones Prohibidas y *Magic Bytes*

1. **Tamaños máximos (`src/lib/upload.ts`, `src/lib/manuals.ts`, `src/lib/mailShare.ts`):**
   - Adjunto estándar: **`10 MB`** (`10 * 1024 * 1024` bytes).
   - Manual PDF: **`25 MB`** (`25 * 1024 * 1024` bytes).
   - Imágenes por reporte público: máximo **`6`** imágenes.
   - Tamaño acumulado en compartición de correo (`MailShare`): **`50 MB`** (`50 * 1024 * 1024` bytes).
2. **Extensiones peligrosas bloqueadas (`DANGEROUS_FILE_EXTENSIONS`, `upload.ts:45-77`):**
   - Rechaza (incluyendo dobles extensiones): `exe`, `bat`, `cmd`, `sh`, `bash`, `ps1`, `vbs`, `js`, `mjs`, `cjs`, `ts`, `py`, `php`, `phtml`, `php3`, `php4`, `php5`, `pl`, `cgi`, `jar`, `apk`, `msi`, `com`, `scr`, `hta`, `ws`, `wsf`, `svg`, `html`, `htm`, `xhtml`.
3. **Verificación binaria por *Magic Bytes* en servidor:**
   - **PDF (`looksLikePdf`):** exige cabecera `[0x25, 0x50, 0x44, 0x46]` (`%PDF`). Si falla tras subir al almacenamiento temporal, el blob se elimina físicamente.
   - **Imágenes (`looksLikeImage`):** valida primeros `12` bytes para JPEG (`FF D8 FF`), PNG (`89 50 4E 47`), GIF (`47 49 46 38`), BMP (`42 4D`), WEBP (`RIFF....WEBP`) y HEIC/AVIF (`....ftyp` + `avif|avis|heic|heix|hevc|mif1|msf1`). Rechaza SVG/HTML; si falla, borra el blob.

---

## 4. Cabeceras de Seguridad, Sanitización, Cifrado y Manejo de Errores

1. **Cabeceras HTTP y CSP (`index.html`, `vite.config.ts`, `public/frame-buster.js`):**
   - `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, protección anti-clickjacking (*frame-ancestors 'none'* / *frame-buster*).
   - En producción, la CSP elimina comodines locales (`127.0.0.1:*`, `localhost:*`).
2. **Sanitización de HTML y CSV (`HtmlFrame.tsx`, `src/lib/export.ts`):**
   - HTML de correos sanitizado prohibiendo `script`, `iframe`, `object`, `embed`, `base`, `form`, `link`, `meta`, `srcset` y atributos `data-*`; renderizado en `iframe` aislado con `sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"`, `referrerPolicy="no-referrer"` e imágenes remotas bloqueadas por defecto.
   - Exportación CSV (`escapeCsvCell`) antepone `'` a cualquier celda que comience por `=`, `+`, `-`, `@`, `\t`, `\r` (`CWE-1236`).
   - Prohibido `eval()`, `new Function()` y renderizado HTML sin sanitizar.
3. **Cifrado de Secretos en Reposo (`src/convex/_auth/secretCrypto.ts`):**
   - `AES-256-GCM` con clave derivada `SHA-256(PULSO_SETTINGS_ENCRYPTION_KEY ?? JWT_PRIVATE_KEY)` para credenciales de `MailSetting`, `AiSetting` y `MailAccount`. Al cliente solo se devuelve una pista enmascarada (`Hint`).
4. **Política de Manejo de Errores (`src/lib/workshopErrors.ts`, `_mail/deliver.ts`):**
   - Errores de dominio se devuelven con código/mensaje funcional claro (sin stack traces en producción salvo `VITE_ERROR_DETAILS=true` o `APP_ENV=development`).
   - Errores de correo en `MailLog` se sanitizan en producción para no exponer tokens o cabeceras internas.

---

## 5. Rate Limiting y Auditoría Inmutable (`SecurityAuditLog`)

| Superficie | Límite | Ventana / Cooldown | Origen |
|---|---|---|---|
| Consulta pública (`/seguimiento`) | `30` / código · `150` global | `1 hora` | `publicLookupLimits.ts` |
| Reenvío OTP | `1` envío / email | `30 s` cooldown (TTL `1 h`) | `otpLimits.ts` |
| Alta pública de incidencias | `30 s` por reportante · `60` global | `1 hora` | `incidentIntake.ts` |
| Subida pública de imágenes | `30` subidas | `1 hora` | `reportUploads.ts` |
| Reto anti-bot PoW | Turnstile o PoW `16 bits` + anti-replay | TTL `15 min` | `humanChallenge.ts` |
| Uso de IA por usuario | `40` llamadas/h (config. `1..500`) + presupuesto mensual | `1 hora` / mes UTC | `ai.ts`, `aiSettings.ts` |

- **`SecurityAuditLog` (`src/convex/audit.ts`, `src/lib/securityAudit.ts`):**
  - Entidad estrictamente **append-only e inmutable**, excluida de `RESET_TABLES`.
  - Registra las **25 acciones activas**: `role_change`, `account_status_change`, `password_change`, `password_reset`, `session_revoked`, `role_permissions_change`, `role_definition_change`, `mail_settings_change`, `mail_account_change`, `mail_cache_clear`, `mail_share_create`, `mail_share_purge`, `mail_share_orphan_purge`, `mail_share_restore_skip`, `ai_settings_change`, `manual_purge`, `label_print`, `workshop_reset`, `global_rate_limit_reached`, `workshop_backup_discard`, `workshop_backup_prune`, `workshop_backup_recovery_failure`, `workshop_backup_export`, `workshop_backup_restore`, `workshop_backup_recover`, `workshop_backup_undo`.
  - En .NET, las auditorías de denegación de acceso deben persistirse mediante un `DbContext` / canal independiente para que no se pierdan si la transacción de negocio hace *rollback*.
