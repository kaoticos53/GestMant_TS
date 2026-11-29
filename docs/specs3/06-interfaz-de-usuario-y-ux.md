# 06 — Especificación de Interfaz de Usuario y UX (`docs/specs3/`)

*Define rutas, guardas de acceso, estructura visual, formularios, tablas, filtros en cascada, ordenación, paginación y persistencia en cliente sin atarse a ningún framework de UI.*

---

## 1. Mapa de Rutas y Guardas de Acceso

| Ruta | Pantalla | Guarda de Acceso | Parámetros |
|---|---|---|---|
| `/` | Portada pública | Pública | Anclas `#taller`, `#avisar`, `#seguimiento` |
| `/auth` | Autenticación (Contraseña / OTP) | Pública (redirige a `/dashboard` al autenticar) | — |
| `/reportar` | Reporte público de incidencia | Pública | — |
| `/seguimiento` y `/seguimiento/:codigo` | Seguimiento público | Pública | `:codigo`, `?codigo=`, `?code=` |
| `/dashboard` | Panel operativo principal | Autenticado + política por pestaña | `?tab=`, `?equipo=`, `?repuesto=` |
| `*` | Página 404 | Pública | — |

### Estructura y Estados del Panel (`/dashboard`)
- **Disposición:** barra lateral fija redimensionable (`208..520 px`, máximo `40 %` del ancho de pantalla, defecto `296 px`) y colapsable; barra superior contextual (selector de tema, escáner de códigos, atajos de teclado, asistente IA, campana de notificaciones); banner de alerta descartable; tarjetas de KPIs; área de contenido protegida por aislamiento de errores; navegación inferior en móvil.
- **Estados visuales globales:** carga inicial (*skeleton*), cuenta desactivada, invitado (`guest`), taller vacío.
- **Modales globales:** informe semanal, resultados IA, atajos de teclado, escáner de códigos de barras/QR y chat flotante del taller.

---

## 2. Formularios Principales y Reglas Dinámicas de Presentación

1. **Reporte Público (`/reportar`):**
   - *Campos:* `NombreReportante` (obligatorio), `RolReportante`, `EmailReportante` (formato email válido obligatorio), `Ubicacion`, `TipoEquipo`, `Modelo`, `NumeroSerie`, `Prioridad` (defecto `normal`), `Descripcion` ($\ge 10$ caracteres obligatorio), `ReportadaEn` (obligatorio), hasta `6` imágenes, campo trampa oculto anti-bot y reto humano.
   - *Regla offline:* si falla la red al enviar, guarda borrador en almacenamiento local y permite envío por lotes ($\le 10$) al reconectar.
2. **Autenticación (`/auth`):**
   - *Contraseña:* correo y contraseña ($\ge 8$ caracteres), conmutador inicio de sesión / registro.
   - *OTP:* paso 1 correo (cooldown `30 s`), paso 2 código numérico de `6` dígitos (validez `300 s`).
3. **Seguimiento Público (`/seguimiento/:codigo`):**
   - Entrada normalizada (mayúsculas, sin espacios ni guiones). Advierte visualmente si detecta caracteres confusables (`0`/`O`, `1`/`I`) sin bloquear; muestra estados diferenciados para carga, límite de tasa, error de red, no encontrado y tarjeta sanitizada.

---

## 3. Las 15 Vistas del Panel Operativo

| # | Pestaña (`NavId`) | Condición de Acceso | Tablas, Filtros, Ordenación y Modales |
|---|---|---|---|
| 1 | `analytics` | Personal no invitado | Selector de lente (`my_day`, `workshop`, `inventory_purchasing`, `system`), periodo (`7d`, `30d`, `90d`, `Todo`) y visor de trabajos en segundo plano. |
| 2 | `incidents` | `viewIncidents` | Selección múltiple para archivado; filtros por estado, `soloMias`, prioridad y búsqueda; 6 modos de ordenación (`recent`, `oldest`, `updatedRecent`, `updatedOldest`, `priority`, `queue`); panel de detalle y modales de verificación, cierre, asignación, petición vinculada, reparación externa, cambio de prioridad, equipo, asistente IA e informes. |
| 3 | `requests` | `viewRequests` | Filtros por 10 estados, equipo, `soloMias` y búsqueda; ordenación (`recent`, `oldest`, `queue`); panel de detalle, creación multi-línea, diálogo unificado de decisión (`aprobar\|rechazar\|entregar\|espera\|devolver\|cancelar`), sustitución de línea, asociación y reversión. |
| 4 | `purchasing` | `viewPurchasing` / `managePurchasing` | 4 sub-pestañas (`pending`, `orders`, `movements`, `history`). El historial ofrece 11 columnas ordenables, selección de celdas, cajón de filtros y exportación TSV/CSV; modales de creación, detalle/eliminación de línea, recepción y cancelación. |
| 5 | `inventory` | `viewInventory` | Tabla virtualizada paginada (`part`, `category`, `location`, `stock`, `minStock`, `price`, acciones); modales de alta/edición, ajuste de stock, conteo físico, movimientos, etiquetas e historial. |
| 6 | `equipment` | `viewEquipment` | Tabla virtualizada paginada; filtros por búsqueda, estado operativo, ubicación, revisión y ocultar dados de baja; modales de detalle, alta/edición, mantenimiento, préstamo, baja, manuales y etiquetas. |
| 7 | `manuals` | `viewManuals` y no invitado | Tabla virtualizada; filtros en cascada (`search`, `type`, `brand` —al cambiar reinicia `model`—, `model`, `equipmentFilter` con `__none__`, `kind`); modales de subida PDF / nota técnica y visor. |
| 8 | `archive` | `viewIncidents` o `viewRequests` | Sub-pestañas incidencias/peticiones/papelera, archivado masivo por fechas, rango de fechas, exportación CSV y detalle en solo lectura. |
| 9 | `mailbox` | `viewMailbox` y no invitado | Panel redimensionable de carpetas, lista paginada en servidor y visor aislado; atajos `j`, `k`, `/`, `Escape`; ajustes de cuenta, sincronización y compartición hacia entidades del taller. |
| 10 | `audit` | `admin` y `viewAudit` | Sub-pestañas `documents` (auditoría documental) y `security` (paginación de 25 registros, detalle de evento y exportación CSV). |
| 11 | `users` | `admin` y `manageUsers` | Tabla de usuarios, ficha de detalle, alta, edición/roles, activación/desactivación y restablecimiento de contraseña. |
| 12 | `permissions` | `admin` y `configurePermissions` | Matriz editable `21` capacidades × roles (capacidades `locked` bloqueadas para no-admin), aviso de cambios sin guardar, creación/edición/borrado de roles personalizados. |
| 13 | `settings` | `manageIncidents` o `decideRequests` o (`admin` y `viewAudit`) | 8 sub-pestañas (`catalogs`, `models`, `alerts`, `storage`, `mail`, `mailbox`, `ai`, `data`), incluyendo copias de seguridad (*dry-run*/restaurar/deshacer), pruebas de conexión y vaciado controlado del taller. |
| 14 | `profile` | Usuario autenticado | Ficha personal, estadísticas propias, incidencias/peticiones recientes, permisos efectivos, edición de perfil y cambio de contraseña. |
| 15 | `machines` | Acceso rápido desde atajos o permisos | Vista rápida de equipos con enlace directo a su ficha. |

---

## 4. Persistencia Local del Cliente

| Clave | Valores / Formato | Defecto | Sincronización |
|---|---|---|---|
| `pulso:queue-density` | `compact` \| `comfortable` | `compact` | Solo cliente |
| `pulso:table-sort:<tabla>:<usuarioId\|anonimo>` | `{ key, direction }` | Orden base | Solo cliente (`inventory`, `equipment`, `manuals`, `users`) |
| `theme` | `light` \| `dark` \| `system` | `system` | Solo cliente |
| `pulso:sidebar-width` | Entero `208..520` (máx. `40%` viewport) | `296` | Sincronizada con servidor |
| `pulso:sidebar-collapsed` | `"1"` \| `"0"` | `"0"` | Sincronizada con servidor |
| `pulso:analytics-lens` | `my_day` \| `workshop` \| `inventory_purchasing` \| `system` | `workshop` | Solo cliente |
| `pulso:work-alert-dismissed` | Referencias/margen descartados | Vacío | Sincronizada con servidor |
| `pulso:empezar-vacio` | Booleano | Inactivo | Solo cliente |
| `pulso-ai-chat-history-v1` | Lista de mensajes del chat IA | `[]` | Solo cliente |
| Borradores offline | Cola de reportes pendientes | `[]` | Local hasta sincronización |
