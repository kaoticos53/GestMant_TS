# 01 — Visión, Arquitectura y Deuda Técnica a Purgar (`docs/specs2/`)

*Especificación Clean-Room orientada a la reconstrucción idiomática en **C# / .NET** de **Pulso Taller (`GestMant_TS`)** manteniendo 100 % de paridad funcional, transaccional y de experiencia de usuario, eliminando las limitaciones y parches heredados de React, TypeScript y Convex.*

---

## 1. Propósito del Sistema

**Pulso Taller** es un sistema integral de gestión de mantenimiento industrial y audiovisual que gobierna el ciclo completo de:
- Recepción pública anónima y seguimiento ciudadano/interno de **incidencias** sobre **equipos** (`.context/architecture.md`).
- Flujo de taller, asignación de **técnicos**, reparación interna/externa, **partes de trabajo** y trazabilidad histórica.
- **Peticiones de repuesto**, reserva y entrega total/parcial desde almacén, devoluciones y control de inventario con compatibilidad por equipo y modelo.
- **Compras a proveedor** (detección de faltantes, órdenes de compra, recepciones con albarán y reversiones).
- **Manuales técnicos** (PDFs validados y notas), **mensajería interna**, **buzón de correo corporativo (Zimbra/IMAP)** con autoetiquetado por reglas + IA y copias compartidas hacia entidades del taller.
- **Asistente IA con RAG híbrido** (búsqueda léxica + vectorial de 1024 dimensiones) y **copias de seguridad cifradas** con validación *dry-run*, *rollback* y recuperación ante fallos.

---

## 2. Arquitectura Objetivo en .NET vs. Capas Actuales

1. **Núcleo de Dominio (`PulsoTaller.Domain`, origen `src/lib/`):**
   - Entidades, objetos de valor, máquinas de estado finitas (`incidentFlow.ts`, `requestFlow.ts`, `purchaseFlow.ts`, `partLifecycle.ts`), cálculos de inventario, generación de documentos y validadores puros.
   - Cero dependencias de UI, ORM o transporte (`tests/arquitectura.test.ts`).
2. **Aplicación y Casos de Uso (`PulsoTaller.Application`, origen `src/convex/`):**
   - Separación estricta **CQRS**: **Commands** (escrituras transaccionales ACID con bloqueo por mantenimiento) y **Queries** (consultas proyectadas mediante `JOIN`s reales).
3. **Infraestructura y Tiempo Real (`PulsoTaller.Infrastructure` + `SignalR` + `Hangfire/Quartz`):**
   - Persistencia relacional con integridad referencial nativa (`Cascade` / `Restrict` / `SetNull`), almacenamiento de blobs (`IBlobStorageService`), cliente Zimbra SOAP, cliente HTTP LLM/Embeddings, envío SMTP/HTTP de correo y **SignalR** exclusivamente para eventos que requieren propagación en vivo a otros usuarios conectados.
4. **Presentación (`PulsoTaller.Web`, origen `src/pages/`, `src/components/`, `src/hooks/`):**
   - Rutas públicas (`/`, `/auth`, `/reportar`, `/seguimiento`, `/seguimiento/:codigo`) y panel privado (`/dashboard`) con reglas reactivas de presentación limpias.

---

## 3. Roles de Usuario y Matriz Detallada de Permisos

### 3.1 Roles Base y Personalizados (`src/lib/roles.ts`, `src/convex/permissions.ts`)
- **`admin`**: Administrador total del sistema. En tiempo de ejecución toda comprobación de capacidad devuelve permitido de forma incondicional (`src/convex/permissions.ts:172`).
- **`manager`**: Responsable de repuestos y coordinación operativa (`COORDINATION_ROLES = ["admin", "manager"]`).
- **`technician`**: Técnico de taller (`DEFAULT_ROLE = "technician"`).
- **`guest`**: Usuario anónimo/invitado. Todas sus capacidades operativas son `false`.
- **Roles personalizados (`kind: "custom"`):** Se almacenan en la entidad `Role`. Su clave `key` se genera normalizando la etiqueta (NFD sin diacríticos, minúsculas, caracteres no alfanuméricos convertidos a guion `-`). No pueden colisionar con claves de sistema, editarse/eliminarse si son de sistema ni eliminarse mientras algún usuario los tenga asignados (`src/convex/permissions.ts:639-795`). Si un rol queda huérfano, su plantilla base es todo denegado (*fail-closed*).
- **Soporte multi-rol:** Un usuario puede tener múltiples roles (`roles: string[]`). La resolución efectiva aplica la **unión lógica OR** entre todos sus roles activos (`src/convex/permissions.ts:177-197`), manteniendo `"admin"` en primera posición si existe.

### 3.2 Matriz de 21 Capacidades (`src/lib/permissions.ts:52-302`)

| Módulo | Capacidad | `admin` | `manager` | `technician` | `guest` | Bloqueada (`locked`) |
|---|---|:---:|:---:|:---:|:---:|:---:|
| Incidencias | `viewIncidents` | Sí | Sí | Sí | No | No |
| Incidencias | `manageIncidents` | Sí | Sí | No | No | No |
| Incidencias | `createIncidentFromMail` | Sí | Sí | Sí | No | No |
| Peticiones | `viewRequests` | Sí | Sí | Sí | No | No |
| Peticiones | `createRequests` | Sí | Sí | Sí | No | No |
| Peticiones | `lookupCatalog` | Sí | Sí | Sí | No | No |
| Peticiones | `decideRequests` | Sí | Sí | No | No | No |
| Compras | `viewPurchasing` | Sí | Sí | No | No | No |
| Compras | `managePurchasing` | Sí | Sí | No | No | No |
| Repuestos | `viewInventory` | Sí | Sí | No | No | No |
| Repuestos | `manageInventory` | Sí | Sí | No | No | No |
| Equipos | `viewEquipment` | Sí | Sí | No | No | No |
| Equipos | `manageEquipment` | Sí | Sí | No | No | No |
| Equipos | `lookupEquipment` | No* | No | No | No | No |
| Manuales | `viewManuals` | Sí | Sí | Sí | No | No |
| Manuales | `manageManuals` | Sí | Sí | No | No | No |
| Correo | `viewMailbox` | Sí | Sí | Sí | No | No |
| Mensajería | `sendMessages` | Sí | Sí | Sí | No | No |
| Administración | `manageUsers` | Sí | No | No | No | **Sí** |
| Administración | `configurePermissions` | Sí | No | No | No | **Sí** |
| Administración | `viewAudit` | Sí | No | No | No | **Sí** |

*\*Nota: En la plantilla por defecto `lookupEquipment` figura `false` para `admin`, pero el evaluador de permisos concede acceso incondicional a `"admin"` (`src/convex/permissions.ts:172`). Las capacidades con `locked = true` jamás pueden activarse en roles no administradores.*

---

## 4. Subsistemas, Almacenamiento y Proveedor de Autenticación

- **Autenticación:**
  1. Credenciales locales: correo + contraseña (mínimo 8 caracteres).
  2. Código temporal por correo (OTP): 6 dígitos generados con CSPRNG, validez `300 s`, *cooldown* de `30 s` por correo y envío vía gateway HTTP.
  3. Sesión anónima (`guest`).
  4. Validación JWT OIDC propio y JWT federado RS256 (JWKS externo).
- **Almacenamiento de Archivos (`IBlobStorageService`):**
  - Sustituye al almacén `_storage` mediante URLs firmadas de subida/descarga, metadatos (`Size`, `ContentType`, `Sha256`) y validación obligatoria de *magic bytes* en servidor.
- **Integraciones Externas:**
  - **Correo saliente:** `vly`, `resend`, `sendgrid`, `mailgun`, `brevo`, `relay` (HTTP→SMTP) y `gmail`, con cola de reintentos (`MailOutbox`), historial (`MailLog`) y buzón de pruebas (`MailSandbox`).
  - **Correo entrante (Zimbra SOAP):** `AuthRequest`, `GetFolderRequest`, `SyncRequest`, `SearchRequest`, `GetMessageRequest` y descarga RFC822 MIME.
  - **IA y Embeddings:** Proveedor compatible con OpenAI/DeepSeek para chat con herramientas, Q&A de incidencias, escáner visual de etiquetas y triage de correo; embeddings de 1024 dimensiones.
  - **Anti-bot público:** Cloudflare Turnstile o Proof-of-Work propio HMAC-SHA256 con tabla anti-replay.

---

## 5. Variables de Entorno Completas

### 5.1 Variables de Cliente (`VITE_*`)
| Nombre | Tipo | Obligatoria | Valor por defecto | Origen | Efecto en el comportamiento |
|---|---|:---:|---|---|---|
| `VITE_CONVEX_URL` | `string` | Sí (runtime) | `null` | `src/main.tsx:52`, `src/lib/attachment.ts:33` | URL base del backend (en .NET: URL base API + Hub SignalR). |
| `VITE_VLY_APP_ID` | `string` | No | `undefined` | `src/instrumentation.tsx:72,165` | Identificador de aplicación para telemetría de errores. |
| `VITE_VLY_MONITORING_URL` | `string` | No | `undefined` | `src/instrumentation.tsx:73` | Endpoint HTTP POST de reporte de errores de cliente. |
| `VITE_VLY_TOOLBAR` | `string` | No | `undefined` | `src/main.tsx:44` | Si es `"true"` en desarrollo, habilita barra de diagnóstico. |
| `VITE_TURNSTILE_SITE_KEY` | `string` | No | `""` | `useHumanChallenge.ts:70` | Clave pública Turnstile; vacía activa modo PoW propio. |
| `VITE_ERROR_DETAILS` | `string` | No | Según `VITE_APP_ENV` | `src/lib/workshopErrors.ts:2,21` | `"true"`/`"1"` expone traza técnica en UI; `"false"`/`"0"` la oculta. |
| `VITE_APP_ENV` | `string` | No | Entorno build | `src/lib/workshopErrors.ts:3,27` | `"production"`/`"prod"` oculta detalles; `"development"`/`"dev"` los muestra. |

### 5.2 Variables de Backend
| Nombre | Tipo | Obligatoria | Valor por defecto | Origen | Efecto en el comportamiento |
|---|---|:---:|---|---|---|
| `CONVEX_SITE_URL` | `string` | Sí | Ninguno | `src/convex/auth.config.ts:22` | Dominio OIDC emisor para tokens JWT propios. |
| `VLY_CONVEX_AUTH_ISSUER` | `string` | No | `"https://freebuff.com"` | `src/convex/auth.config.ts:9` | Emisor y base JWKS para JWT federado RS256. |
| `VLY_INTEGRATION_BASE_URL` | `string` | No | `"https://integrations.vly.ai"` | `src/convex/auth/emailOtp.ts:56` | URL base del gateway HTTP para envío de OTP. |
| `VLY_INTEGRATION_KEY` | `string` | Para OTP / `vly` | Lanza error en OTP | `emailOtp.ts:61`, `mailSettings.ts:90` | Token Bearer para gateway de OTP y correo de plataforma. |
| `INITIAL_ADMIN_EMAIL` | `string` | No | `undefined` | `src/convex/members.ts:123` | Correo al que se asigna `"admin"` al registrarse; si no existen admins, el primer usuario también recibe `"admin"`. |
| `DEEPSEEK_API_KEY` | `string` | No | `""` | `aiSettings.ts:58`, `ai.ts:115` | Clave LLM de respaldo si no hay clave cifrada en base de datos. |
| `CLOUDFLARE_AI_API_TOKEN` | `string` | No | `AI_EMBEDDING_API_KEY` | `src/convex/aiSettings.ts:63` | Token principal del servicio de embeddings. |
| `AI_EMBEDDING_API_KEY` | `string` | No | `""` | `src/convex/aiSettings.ts:64` | Token alternativo de respaldo para embeddings. |
| `TURNSTILE_SECRET_KEY` | `string` | No | `null` | `src/convex/humanChallenge.ts:40` | Secreto servidor para validar tokens Turnstile. |
| `PULSO_CHALLENGE_SECRET` | `string` | No | `JWT_PRIVATE_KEY` | `src/convex/humanChallenge.ts:45` | Secreto HMAC para emitir/verificar retos PoW. |
| `PULSO_SETTINGS_ENCRYPTION_KEY` | `string` | No | `JWT_PRIVATE_KEY` | `secretCrypto.ts:30` | Clave maestra (SHA-256 → AES-256-GCM) para cifrar secretos en reposo. |
| `JWT_PRIVATE_KEY` | `string` | Para Auth/Cifrado | `null` | `humanChallenge.ts:47`, `secretCrypto.ts:32` | Clave privada de firma JWT y fallback de cifrado/PoW. |
| `SITE_URL` | `string` | No | `undefined` | `incidentMail.ts:243`, `weeklyReport.ts:116` | URL pública incluida en enlaces de correos salientes. |
| `RESEND_API_KEY`, `SENDGRID_API_KEY`, `MAILGUN_API_KEY`, `BREVO_API_KEY`, `MAIL_RELAY_TOKEN`, `GMAIL_APP_PASSWORD` | `string` | No | `""` | `mailSettings.ts:90`, `src/lib/mail.ts:86-152` | Credenciales por proveedor de correo saliente. |
| `APP_ENV`, `NODE_ENV` | `string` | No | `"production"` | `_mail/deliver.ts:192-193` | Controla sanitización de errores en historial de correo. |

---

## 6. Deuda Técnica y Workarounds Detectados a Evitar en .NET

La nueva implementación en **C# / .NET** **NO debe replicar** los siguientes parches impuestos por la arquitectura documental de Convex y el cliente React actual:

1. **Consultas N+1 y JOINs simulados en memoria (`Promise.all` + `get`):**
   - *Origen detectado:* `src/convex/incidents.ts:247,285`, `src/convex/partRequests.ts:144,200,232`, `src/convex/manuals.ts:218,243,672`, `src/convex/mailBody.ts:165`, `src/convex/_purchasing/queries.ts:135`, `src/convex/_ai/workshopTools.ts:44,114,273,445`.
   - *Solución en .NET:* Usar proyecciones SQL directas (`SELECT ... JOIN` / `Include` / Dapper multi-mapping / EF Core `Select` proyectado) en una única consulta por caso de uso.
2. **Cálculo en memoria de agregados y stock reservado:**
   - *Origen detectado:* `src/convex/_inventory/reservedStock.ts:39` recorre peticiones aprobadas y en espera para sumar reservas; `src/convex/dashboard.ts:122-348` y `src/convex/_stats/dashboardStats.ts:82` hacen múltiples lecturas paralelas para mantener contadores denormalizados.
   - *Solución en .NET:* Calcular KPIs y agregaciones mediante consultas `GROUP BY` / `SUM` / vistas SQL indexadas, eliminando la necesidad de mantener sincronizada la tabla `dashboardStats` como caché frágil (salvo estadísticas públicas cacheadas `PublicStat` con TTL explícito).
3. **Borrados en cascada manuales mediante bucles `for`:**
   - *Origen detectado:* `src/convex/mailAccounts.ts:81,93` (borra `mailHeaders` y `mailFolders` uno a uno), `src/convex/members.ts:737,739` (tokens y sesiones), `src/convex/catalogs.ts:547`, `src/convex/trash.ts:368,401`, `src/convex/backgroundJobs.ts:198,294`, `src/convex/workshopBackup.ts:174,668`.
   - *Solución en .NET:* Definir restricciones de integridad referencial reales en el esquema SQL (`ON DELETE CASCADE`, `ON DELETE RESTRICT` o `ON DELETE SET NULL`) y operaciones masivas `ExecuteDeleteAsync` / `TRUNCATE` controlado dentro de transacciones ACID.
4. **Denormalizaciones accidentales por límites de consulta:**
   - *Origen detectado:* Campos repetidos como `assigneeName`, `workshopAssigneeName`, `partCode`, `partName`, `equipmentCode`, `equipmentName`, `orderReference`, `supplier` copiados en `incidents`, `stockMovements`, `equipmentMovements`, `purchaseRequests`, `receptions`.
   - *Solución en .NET:* Normalizar por clave foránea (`AssigneeId`, `SparePartId`, `EquipmentId`, `PurchaseOrderId`) como **fuente única de verdad**, conservando instantáneas históricas (*snapshots*) **únicamente** donde el dominio exige inmutabilidad histórica (por ejemplo `EquipmentSnapshot` al enviar a reparación externa o `UnitPrice` / descripción de línea en el momento de una orden de compra o recepción).
5. **Cadenas de sincronización en cliente (`useEffect`) y múltiples suscripciones separadas:**
   - *Origen detectado:* `src/pages/Dashboard.tsx:216` y `useDashboardState.ts` sincronizan parámetros de URL, ancho de barra lateral y alertas descartadas; `ManualsView` encadena cambios de marca para reiniciar modelo; múltiples `useQuery` montan una sola vista.
   - *Solución en .NET:* Devolver DTOs compuestos por pantalla desde un único endpoint/Query y modelar la UI con estado unidireccional y reglas declarativas de presentación (sin efectos secundarios encadenados).
6. **Límites artificiales de tamaño de documento en buzón (`mailBodies` / `mailCache`):**
   - *Origen detectado:* Truncado y partición en `mailHeaders` + `mailBodies` + `mailAttachments` con limpieza LRU forzada por el límite de 1 MB por documento y cuotas de almacenamiento de Convex.
   - *Solución en .NET:* Mantener las cabeceras en SQL y delegar cuerpos MIME grandes/adjuntos al `IBlobStorageService` con una política de retención configurable y limpia, sin truncar texto/HTML arbitrariamente salvo por seguridad de renderizado.
