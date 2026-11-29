# 08 — Criterios de Aceptación Agnósticos (`docs/specs3/`)

*Escenarios **Given / When / Then** independientes de plataforma para certificar paridad funcional, transaccional, de seguridad y de tiempo real en cualquier implementación.*

---

## 1. Autenticación, RBAC y Mantenimiento

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-01** | Primer administrador automático | No existen administradores activos o el correo verificado coincide con `INITIAL_ADMIN_EMAIL`. | El usuario completa su primer acceso autenticado. | Se le asigna el rol `admin` sin correos fijos en código fuente. |
| **AC-02** | Desactivación y revocación inmediata | Un usuario tiene sesiones activas. | Un administrador desactiva su cuenta. | Se revocan sus sesiones, toda operación posterior es rechazada, ve la pantalla de cuenta inactiva y queda registrado en auditoría de seguridad. |
| **AC-03** | Protección de capacidades `locked` | Un administrador edita un rol no administrador. | Intenta habilitar `manageUsers`, `configurePermissions` o `viewAudit`. | El sistema rechaza la operación preservando las capacidades bloqueadas solo para `admin`. |
| **AC-04** | Bloqueo transaccional por mantenimiento | Existe un bloqueo activo en `BloqueoMantenimiento` (`LatidoEn < 30 s`). | Cualquier usuario intenta ejecutar un comando de negocio. | El sistema rechaza la escritura informando mantenimiento en curso. |

---

## 2. Recepción Pública, Archivos y Seguimiento

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-05** | Reporte público con reto anti-bot y lotes offline | Un visitante supera el reto anti-bot, adjunta hasta 6 imágenes válidas y pierde conexión temporalmente. | Reconecta y envía borradores por lotes ($\le 10$). | Se deduplica por `IdBorradorCliente`, se asignan `INC-XXXX` y `XXXX-XXXX`, se vincula equipo si coincide y se encolan correos e índice RAG. |
| **AC-06** | Validación binaria por *magic bytes* | Un usuario sube un ejecutable o PDF/imagen falsificados. | El servidor verifica la firma binaria. | Rechaza el archivo, elimina el blob temporal y no guarda referencia. |
| **AC-07** | Seguimiento público y control de tasa | Existe incidencia `AB23-CD45`. | El visitante busca `ab23 cd45` o supera `30` consultas/h por código (`150` globales). | Normaliza y muestra estado público sanitizado; advierte confusables (`0`/`O`, `1`/`I`); al superar cuota bloquea por límite de tasa. |

---

## 3. Incidencias, Concurrencia, Notas y Equipos

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-08** | Concurrencia optimista | Dos técnicos abren la misma incidencia con `ActualizadoEn = T1`. | El técnico A guarda (`T2`) y luego el técnico B envía `T1`. | La operación de B falla con error de conflicto obligando a recargar. |
| **AC-09** | Ventana de 15 minutos para notas | Un técnico publica una nota en una incidencia. | Intenta editarla antes vs. después de `15 min`. | Antes de 15 min se edita guardando versión previa; después de 15 min se rechaza. |
| **AC-10** | Parte de trabajo automático al cerrar | Incidencia vinculada a un equipo en `in_workshop` o `external_repair`. | Se cierra la incidencia (`resolved` o `unresolved`). | En la misma transacción se crea `ParteTrabajo` (`repair`), el equipo vuelve a `operational` y se notifica en tiempo real. |

---

## 4. Peticiones, Inventario, Compras y Ciclos

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-11** | Reserva, entrega parcial y desbloqueo | Petición vinculada a incidencia `waitingParts` por 5 unidades con `Stock = 5`. | Se aprueba, se entregan 3 y luego 2. | Tras aprobar: `Stock = 0`, `StockReservado = 5`. Con 3: `StockReservado = 2`, sigue `approved`. Con 2 más: pasa a `issued` y la incidencia pasa a `repairing`. |
| **AC-12** | Devolución sana vs. dañada | Una línea tiene 5 unidades entregadas. | Se devuelven 2 en buen estado y 1 dañada. | `Stock` aumenta en `+2` (`request_return`), la dañada registra `damage` sin sumar stock y `CantidadDevuelta = 3`. |
| **AC-13** | Compras, recepción y reversión | Repuesto activo con `Stock = 1`, petición por 4 y orden `OC-0001`. | Se reciben 3 unidades y luego se revierte la recepción. | Al recibir: `Stock = 4`, orden `completed`, petición `materialReceived`. Al revertir: `Stock = 1` (`supplier_return`), compra vuelve a `ordered`. |
| **AC-14** | Detección de ciclos de reemplazo | Repuesto `A` apunta a `B` como reemplazo. | Se intenta asignar `A` como reemplazo de `B`. | El validador detecta el ciclo y rechaza el cambio. |

---

## 5. Buzón, IA, Respaldo, Reset y Tareas Programadas

| ID | Escenario | Given | When | Then |
|---|---|---|---|---|
| **AC-15** | Aislamiento estricto de buzón e IA | Usuarios A y B tienen buzones y chunks privados (`scope = mailbox`). | Usuario B consulta buzón o búsqueda RAG. | Solo obtiene registros y fragmentos con `PropietarioId == B.Id`. |
| **AC-16** | Respaldo *dry-run* y recuperación automática | Respaldo cifrado ($\ge 10$ chars) con lote inválido o caída a mitad de restauración (>30 s sin latido). | Se ejecuta restauración o dispara el cron de recuperación. | El *dry-run* aborta sin borrar datos; una caída en curso revierte automáticamente al snapshot previo. |
| **AC-17** | Inmutabilidad de auditoría tras vaciado | Existen datos operativos y registros en `RegistroAuditoriaSeguridad`. | Se ejecuta `VaciarTaller`. | Se limpian las tablas operativas mientras `RegistroAuditoriaSeguridad` permanece intacto y registra el evento de vaciado. |
| **AC-18** | Idempotencia de las 22 tareas programadas | Planificador activo. | Se ejecutan las 22 tareas periódicas. | Todas son idempotentes y no duplican efectos ni colisionan entre sí. |
