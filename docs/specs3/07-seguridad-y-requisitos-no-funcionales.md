# 07 — Seguridad, Aislamiento y Requisitos No Funcionales (`docs/specs3/`)

*Controles de seguridad, privacidad, cifrado, validación binaria, límites anti-abuso y auditoría inmutable independientes de plataforma.*

---

## 1. Autenticación, Sesiones y Asignación Inicial

1. **Métodos Soportados:** correo + contraseña ($\ge 8$ caracteres), código OTP de 6 dígitos (CSPRNG, validez `300 s`, *cooldown* `30 s`), sesión anónima (`guest`), tokens JWT OIDC propios y JWT `RS256` federados.
2. **Primer Acceso:** usuarios anónimos reciben `guest`; usuarios autenticados nuevos reciben `admin` si su correo verificado coincide con `INITIAL_ADMIN_EMAIL` o si aún no existe ningún administrador activo, y `technician` en cualquier otro caso.
3. **Revocación de Sesiones:** al cambiar contraseña o desactivar un usuario, todas sus sesiones y tokens de refresco activos quedan invalidados de inmediato.

---

## 2. Aislamiento de Datos

- **Buzón de Correo:** todas las cuentas, carpetas, cabeceras, cuerpos, adjuntos y reglas pertenecen exclusivamente a su propietario (`UsuarioId`); ningún otro rol puede consultarlos salvo compartición explícita en `CopiaCompartidaCorreo`.
- **Memoria RAG:** los fragmentos privados (`scope = mailbox`) se filtran obligatoriamente por `PropietarioId == Actor.Id`; los compartidos (`scope = shared`) se filtran por los módulos autorizados por el RBAC del actor.
- **Seguimiento Público:** nunca expone notas internas, correos de reportantes ni nombres de técnicos.

---

## 3. Límites de Archivos, Extensiones Bloqueadas y *Magic Bytes*

- **Límites:** adjunto estándar $\le 10\text{ MB}$; manual PDF $\le 25\text{ MB}$; máximo `6` imágenes por incidencia pública; compartición de correo $\le 50\text{ MB}$.
- **Extensiones Prohibidas (incluyendo dobles extensiones):** `exe`, `bat`, `cmd`, `sh`, `bash`, `ps1`, `vbs`, `js`, `mjs`, `cjs`, `ts`, `py`, `php`, `phtml`, `php3-5`, `pl`, `cgi`, `jar`, `apk`, `msi`, `com`, `scr`, `hta`, `ws`, `wsf`, `svg`, `html`, `htm`, `xhtml`.
- **Verificación Binaria Obligatoria en Servidor:**
  - **PDF:** primeros 4 bytes `%PDF` (`0x25 0x50 0x44 0x46`).
  - **Imágenes:** primeros 12 bytes validando JPEG (`FF D8 FF`), PNG (`89 50 4E 47`), GIF (`47 49 46 38`), BMP (`42 4D`), WEBP (`RIFF....WEBP`) o HEIC/AVIF (`....ftyp` + familia válida). Todo archivo inválido se elimina físicamente del almacenamiento.

---

## 4. Cifrado, Sanitización y Manejo de Errores

- **Cifrado en Reposo:** secretos de integraciones (correo saliente, IA, credenciales de buzón) cifrados con **AES-256-GCM** usando clave derivada por SHA-256 de la clave maestra del servidor. Al cliente solo se expone una pista enmascarada.
- **Sanitización Web y Exportaciones:**
  - HTML de correos sanitizado (prohibido `script`, `iframe`, `object`, `embed`, `base`, `form`, `link`, `meta`, `srcset`, `data-*`), renderizado en contenedor aislado sin ejecución de scripts ni carga automática de imágenes remotas.
  - Exportación CSV protegida contra inyección de fórmulas (`CWE-1236`) anteponiendo `'` a valores iniciados en `=`, `+`, `-`, `@`, `\t`, `\r`.
  - Cabeceras HTTP: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, protección anti-clickjacking y CSP estricta sin comodines locales en producción.
- **Política de Errores:** en producción se devuelven mensajes funcionales sin trazas técnicas ni credenciales internas.

---

## 5. Control de Tasa y Auditoría Inmutable

| Superficie | Límite | Ventana / Cooldown |
|---|---|---|
| Seguimiento público | `30` / código · `150` global | `1 hora` |
| Reenvío OTP | `1` envío / correo | `30 s` cooldown (`1 h` TTL) |
| Alta pública de incidencias | `30 s` por reportante · `60` global | `1 hora` |
| Subida pública de imágenes | `30` subidas | `1 hora` |
| Reto anti-bot PoW | `16 bits` + anti-replay | `15 min` TTL |
| Uso IA por usuario | `40` llamadas/h (config. `1..500`) + presupuesto mensual | `1 hora` / mes UTC |

- **`RegistroAuditoriaSeguridad`:** registro estrictamente **inmutable (append-only)**, excluido del vaciado de taller, que audita las **25 acciones críticas** (cambios de rol/estado/contraseña/sesiones/permisos, configuración y caché de correo, comparticiones, configuración IA, purgas, impresión de etiquetas, vaciado del taller, límites globales alcanzados y operaciones de respaldo/restauración/recuperación). Las denegaciones críticas deben persistirse aunque la operación principal se revierta.
