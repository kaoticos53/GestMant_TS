# 01 — Visión del Sistema, Arquitectura Agnóstica y Control de Acceso (`docs/specs3/`)

*Especificación funcional y arquitectónica 100 % agnóstica de lenguaje, framework, base de datos y proveedor de infraestructura, diseñada para reconstruir **Pulso Taller** en cualquier ecosistema tecnológico manteniendo paridad funcional, transaccional y operativa.*

---

## 1. Propósito del Sistema y Vocabulario Ubicuo

**Pulso Taller** es un sistema de gestión integral de mantenimiento industrial y audiovisual que gobierna de principio a fin:
1. La recepción pública anónima y seguimiento ciudadano/interno de **incidencias** sobre **equipos**.
2. El ciclo operativo de taller, asignación de **técnicos**, reparación interna o externa, **partes de trabajo** y trazabilidad histórica.
3. Las **peticiones de repuesto**, reserva y entrega total o parcial desde almacén, devoluciones e inventario con compatibilidad por equipo y modelo.
4. Las compras a proveedor (detección de faltantes, órdenes de compra, recepciones con albarán y reversiones).
5. La documentación técnica (**manuales** PDF y notas), mensajería interna, **buzón de correo corporativo** con autoetiquetado (reglas + IA) y compartición hacia expedientes del taller.
6. Un asistente conversacional con recuperación híbrida (léxica + vectorial) y copias de seguridad cifradas con validación previa y reversión automática.

### Glosario Ubicuo Obligatorio
- **Incidencia:** reporte de fallo, anomalía o necesidad de intervención sobre un equipo o instalación (nunca *ticket*, *avería* o *fallo*).
- **Equipo:** activo físico inventariado susceptible de mantenimiento, préstamo o baja (nunca *máquina*, *aparato* o *dispositivo*).
- **Petición de repuesto:** solicitud formal de material de almacén vinculada o no a una incidencia (nunca *solicitud de material* o *pedido interno*).
- **Parte de trabajo:** ficha histórica de intervención/reparación generada sobre un equipo (nunca *informe* u *orden de servicio*).
- **Técnico:** profesional asignado a la ejecución de tareas de mantenimiento (nunca *operario* o *mecánico*).

---

## 2. Arquitectura Lógica Independiente de Tecnología

El sistema se organiza en **4 capas desacopladas** bajo el principio de inversión de dependencias:

1. **Núcleo de Dominio (Puro):**
   - Entidades, objetos de valor, máquinas de estado finitas, cálculos de stock/compras, generación de códigos/referencias y validadores puros.
   - Sin dependencias hacia interfaces de usuario, motores de persistencia ni red.
2. **Capa de Aplicación (Casos de Uso CQRS):**
   - **Comandos:** operaciones de escritura transaccionales ACID (lectura-validación-escritura atómica + verificación de autorización + bloqueo de mantenimiento + publicación de eventos).
   - **Consultas:** lecturas puras proyectadas con sus relaciones resueltas en una única operación (evitando lecturas iterativas N+1).
   - **Procesos Asíncronos y Tareas Programadas:** ejecución fuera de transacción para I/O externo y trabajos periódicos idempotentes.
3. **Puertos e Infraestructura (Adaptadores Intercambiables):**
   - **Persistencia Relacional / Documental ACID:** con integridad referencial nativa (`Cascada`, `Restringido`, `AnularReferencia`).
   - **Almacén de Objetos Binarios:** emisión de URLs/tickets temporales de subida y descarga, metadatos (`Tamaño`, `TipoMIME`, `Sha256`) y borrado físico.
   - **Canal de Eventos en Tiempo Real:** difusión selectiva (WebSockets/SSE/polling) únicamente para cambios de estado compartidos.
   - **Planificador de Trabajos:** ejecución periódica distribuida con bloqueo anti-solapamiento.
   - **Integraciones Externas:** correo saliente (SMTP/HTTP), correo entrante corporativo (Zimbra SOAP/IMAP + MIME), proveedor LLM/Visión, servicio de embeddings de 1024 dimensiones y verificación anti-bot (Turnstile o Proof-of-Work HMAC).
4. **Capa de Presentación:**
   - Interfaz web responsiva con rutas públicas y privadas, estado unidireccional y almacenamiento local del navegador para preferencias de usuario.

---

## 3. Roles de Usuario y Matriz RBAC

### 3.1 Definición de Roles
- **`admin` (Administrador):** acceso total incondicional a todas las capacidades y administración del sistema.
- **`manager` (Coordinador / Responsable de Repuestos):** gestión operativa completa de incidencias, peticiones, compras, inventario, equipos y manuales.
- **`technician` (Técnico):** rol operativo por defecto al registrar personal; consulta incidencias/manuales, crea peticiones, usa buzón y mensajería.
- **`guest` (Invitado / Anónimo):** sin capacidades operativas ni acceso a módulos internos.
- **Roles Personalizados (`custom`):** creados dinámicamente con clave normalizada (minúsculas, sin acentos ni diacríticos, caracteres no alfanuméricos reemplazados por `-`). No pueden colisionar con claves del sistema ni eliminarse mientras existan usuarios asignados. Si un rol queda sin plantilla, adopta política cerrada (*todo denegado*).
- **Multi-rol:** un usuario puede poseer múltiples roles simultáneamente; sus permisos efectivos resultan de la **unión lógica OR** de todos ellos.

### 3.2 Matriz de 21 Capacidades

| Módulo | Capacidad | `admin` | `manager` | `technician` | `guest` | Exclusiva `admin` (`locked`) |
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
| Equipos | `lookupEquipment` | Sí* | No | No | No | No |
| Manuales | `viewManuals` | Sí | Sí | Sí | No | No |
| Manuales | `manageManuals` | Sí | Sí | No | No | No |
| Correo | `viewMailbox` | Sí | Sí | Sí | No | No |
| Mensajería | `sendMessages` | Sí | Sí | Sí | No | No |
| Administración | `manageUsers` | Sí | No | No | No | **Sí** |
| Administración | `configurePermissions` | Sí | No | No | No | **Sí** |
| Administración | `viewAudit` | Sí | No | No | No | **Sí** |

*\*El evaluador de permisos concede acceso incondicional al rol `admin` sobre todas las capacidades.*

---

## 4. Parámetros de Configuración del Entorno (Agnósticos)

| Parámetro | Alcance | Obligatorio | Valor por defecto | Propósito |
|---|---|:---:|---|---|
| `API_BASE_URL` | Cliente | Sí | — | Punto de entrada del backend y canal en tiempo real. |
| `APP_ENV` | Cliente / Servidor | No | `production` | Controla nivel de detalle técnico en errores y políticas de CSP. |
| `SHOW_ERROR_DETAILS` | Cliente | No | Según `APP_ENV` | Permite exponer traza técnica en entorno de desarrollo. |
| `TURNSTILE_SITE_KEY` | Cliente | No | Vacío | Si se define, usa Turnstile; si no, activa Proof-of-Work propio. |
| `TURNSTILE_SECRET_KEY` | Servidor | No | Nulo | Clave privada para validar tokens Turnstile. |
| `CHALLENGE_HMAC_SECRET` | Servidor | No | `AUTH_SIGNING_KEY` | Secreto HMAC-SHA256 para emitir y validar retos PoW. |
| `AUTH_ISSUER_URL` | Servidor | Sí | — | Emisor OIDC principal de tokens de sesión. |
| `FEDERATED_AUTH_ISSUER` | Servidor | No | Opcional | Emisor externo RS256 y URL base de JWKS federado. |
| `OTP_GATEWAY_URL` / `OTP_GATEWAY_KEY` | Servidor | Para OTP | — | Servicio HTTP externo para envío de códigos OTP de 6 dígitos. |
| `INITIAL_ADMIN_EMAIL` | Servidor | No | Nulo | Correo promovido automáticamente a `admin` en el primer acceso. |
| `SETTINGS_ENCRYPTION_KEY` | Servidor | Sí | `AUTH_SIGNING_KEY` | Clave maestra (derivada con SHA-256 → AES-256-GCM) para cifrar secretos en reposo. |
| `PUBLIC_SITE_URL` | Servidor | No | Nulo | URL base incluida en enlaces de correos salientes. |
| `LLM_API_KEY` | Servidor | No | Vacío | Clave de respaldo para proveedor LLM si no hay clave cifrada en ajustes. |
| `EMBEDDING_API_KEY` | Servidor | No | Vacío | Token de respaldo para generación de vectores de 1024 dimensiones. |
| `MAIL_PROVIDER_CREDENTIALS` | Servidor | No | Vacío | Claves/tokens de respaldo por proveedor de correo saliente (`vly`, `resend`, `sendgrid`, `mailgun`, `brevo`, `relay`, `gmail`). |
