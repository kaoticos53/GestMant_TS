# 04 — Catálogo de Casos de Uso, Contratos HTTP y Tareas Programadas (`docs/specs3/`)

*Especificación agnóstica de contratos de entrada/salida, precondiciones, invariantes, efectos secundarios, endpoints HTTP y 22 tareas programadas.*

---

## Regla Transversal de Ejecución
- **Comandos Protegidos:** verifican sesión autenticada no anónima, cuenta activa (`Activo == true`), capacidad RBAC requerida, propiedad del recurso (cuando aplique) y ausencia de bloqueo activo en `BloqueoMantenimiento` (`LatidoEn` < `30 s`).
- **Consultas Protegidas:** si el usuario no está autenticado, es anónimo o está inactivo, devuelven colección vacía o nulo; resuelven relaciones en una única consulta proyectada sin lecturas iterativas N+1.

---

## 1. Dominio Incidencias

### 1.1 Comandos
1. **`ReportarIncidenciaPublica`** *(pública + reto anti-bot; soporta lote máx. 10 borradores)*:
   - *Entrada:* `IdBorradorCliente?`, `NombreReportante`, `EmailReportante`, `Descripcion (>= 10 chars)`, `ReportadaEn`, `Prioridad`, `TicketsImagen[]?`, `TokenReto`, campos de equipo/ubicación.
   - *Lógica:* deduplica por `IdBorradorCliente`, reclama subidas en `SubidaReportePublico`, genera `INC-XXXX` y `CodigoPublico`, vincula `Equipo` si coincide unívocamente, crea `Incidencia` (`reported`), notifica coordinadores, encola correo a reportante/staff y actualiza índice RAG.
2. **`AsignarIncidencia` / `AutoasignarIncidencia`**: valida concurrencia optimista (`ActualizadoEnEsperado`) y transición de máquina de estados; asigna técnico y añade entrada de historial.
3. **`VerificarIncidencia`**: transición a `resolved` (en sitio), `workshop` (taller) o `unresolved`. Si cierra y hay `EquipoId`, crea `ParteTrabajo` (`repair`) y restaura `Equipo.EstadoOperativo = operational`; si pasa a taller, fija `in_workshop`.
4. **`EnviarAReparacionExterna` / `RecibirDeReparacionExterna`**: captura instantánea inmutable del equipo, RMA, taller externo y pasa a `externalRepair`; al recibir registra coste/albarán y vuelve a `workshop`.
5. **`CerrarIncidencia`, `ReabrirIncidencia`, `CambiarPrioridad`, `CrearRecurrencia`**: aplican máquina de estados, concurrencia optimista, parte de trabajo automático al cerrar y notificaciones.
6. **`AdjuntarDocumento`, `ActualizarDocumento`, `EliminarDocumento`**: registran auditoría en `LogDocumentoIncidencia` y notifican si la incidencia ya estaba cerrada.
7. **`AgregarNota`, `EditarNota`, `RestaurarVersionNota`, `OcultarNota`, `RestaurarNota`**: `EditarNota` exige autoría y plazo $\le 15\text{ min}$.
8. **`ArchivarIncidencia`, `DesarchivarIncidencia`, `ArchivarCerradasAntesDe`, `RetirarAPapelera`, `RestaurarDePapelera`, `EliminarDefinitivamente`**.

### 1.2 Consultas Proyectadas
- **`ListarIncidencias` / `ListarIncidenciasPaginadas`**: filtros por estado, `soloMias`, prioridad y búsqueda textual; ordenación (`recent`, `oldest`, `updatedRecent`, `updatedOldest`, `priority`, `queue`).
- **`ObtenerDetalleIncidencia`**: proyecta incidencia, equipo, técnicos, documentos (con URLs de descarga firmadas), historial, notas y peticiones vinculadas.
- **`ConsultarSeguimientoPublico`** *(pública con límite 30/h por código y 150/h global)*: normaliza código y proyecta estado y cronología pública sanitizada sin notas internas ni correos.

---

## 2. Dominio Peticiones de Repuesto

- **Comandos:**
  - **`CrearPeticionRepuesto`** (`createRequests`): genera `PET-XXXX`; si tiene `IncidenciaId`, mueve la incidencia a `waitingParts` y notifica al técnico.
  - **`AprobarPeticion`** (`decideRequests`): valida stock suficiente, reserva (`Stock -= Q`, `StockReservado += Q`, `request_reserve`) y registra decisión.
  - **`EntregarLineasPeticion`** (`decideRequests`): entrega total o parcial, descuenta `StockReservado`; al completarse pasa a `issued` y desbloquea incidencia (`waitingParts → repairing`).
  - **`DevolverMaterialPeticion`** (`decideRequests`): registra devolución a stock (`request_return`) o merma (`damage`); si el neto entregado llega a `0`, pasa a `returned`.
  - **`PonerEnEspera`, `ReanudarPeticion`, `SolicitarPresupuesto`, `RechazarPeticion`, `RevertirAprobacion`, `SustituirLinea`, `AsociarIncidencia`, `CancelarPeticion`, `Archivar/Papelera`**.
- **Consultas:** `ListarPeticiones`, `ListarPeticionesPaginadas`, `ObtenerDetallePeticion`.

---

## 3. Dominio Compras e Inventario

- **Compras (`managePurchasing`):** `SolicitarCompraFaltantes` (excluye `discontinued`), `CrearOrdenCompra` (`OC-XXXX` agrupando mismo proveedor), `RecibirOrdenCompra` (incrementa stock, `purchase_reception`, actualiza orden y cambia petición cubierta a `materialReceived`), `RevertirRecepcion` (`supplier_return`), `CancelarOrden`, `CancelarLineaOrden`, `CancelarPeticionCompra`, `SolicitarReposicionMinimo`.
- **Consultas de Compras (`viewPurchasing`):** `ListarPeticionesCompra`, `ListarOrdenesCompra` (paginada), `ListarRecepciones`, `ListarHistorialCompras` (11 columnas proyectadas).
- **Inventario (`manageInventory` / `viewInventory`):** `CrearRepuesto`, `ActualizarRepuesto` (con prevención de ciclos en reemplazos), `AjustarStockManual`, `AplicarConteoInventario`, `ReconciliarStockReservado`, `EliminarRepuesto`; consultas `ListarRepuestos`, `ListarRepuestosPaginadas`, `ListarMovimientosStock`.

---

## 4. Dominio Equipos, Manuales y Catálogos

- **Equipos (`manageEquipment`):** `CrearEquipo`, `ActualizarEquipo`, `PrestarEquipo`, `DevolverPrestamoEquipo`, `DarDeBajaEquipo`, `EliminarEquipo`, CRUD `ModeloEquipo`, CRUD `ParteTrabajo`, `ListarMovimientosEquipo`.
- **Manuales (`manageManuals` / `viewManuals`):** `SolicitarUrlSubidaManual`, `VerificarPdfManual` (`%PDF-` y $\le 25\text{ MB}$), `CrearManual`, `ActualizarManual`, `EliminarManual`; consultas `ListarManuales` (filtros en cascada `Tipo`, `Marca`, `Modelo`, `EquipoId`/`__none__`, `TipoContenido`) y `ObtenerDetalleManual`.
- **Catálogos:** `ListarCatalogos`, `ListarCatalogosPublicos`, `AsegurarElementoCatalogo`, `ActualizarElementoCatalogo` (propaga renombre), `FusionarDuplicadosCatalogo`, `EliminarElementoCatalogo`.

---

## 5. Dominio Correo, Mensajería, Notificaciones e IA

- **Buzón Corporativo (`viewMailbox`, aislado por usuario):** `GuardarCuentaCorreo`, `ProbarConexionCorreo`, `IniciarSincronizacionCorreo` (trabajo en segundo plano + lease `15 min`), `AbrirMensajeCorreo` (descarga MIME + BlobStorage), `AutoetiquetarCarpeta` (reglas deterministas + LLM), `CompartirCorreoAEntidad`, `CrearIncidenciaDesdeCorreo`, `VaciarCacheCorreo`.
- **Correo Saliente, Mensajería y Notificaciones:** `GuardarConfigCorreo`, `EnviarCorreoPrueba`, `ReintentarColaSalida`, `EnviarMensajeInterno`, `MarcarHiloLeido`, `ListarNotificaciones`, `MarcarNotificacionLeida`, `BusquedaGlobal` (filtrada por RBAC).
- **IA y RAG:** `GuardarConfigIA`, `ProbarConexionIA`, `ExtraerEtiquetaEquipo` (Visión), `ConsultarIncidenciasIA`, `ChatTallerIA` (con herramientas y presupuesto mensual), `ConfirmarOrdenPropuestaIA`, `ReconstruirIndiceRAG`, `GuardarHechoMemoriaIA`, `BuscarMemoriaHibrida` (texto + vector 1024).

---

## 6. Dominio Administración, Auditoría, Almacenamiento y Respaldo

- **Usuarios y Permisos:** `AsegurarRolInicial`, `ActualizarPerfil`, `GuardarPreferenciaBarraLateral`, `DescartarAlertaTrabajo`, `CrearUsuario`, `ActualizarUsuario`, `AsignarRolesUsuario`, `CambiarEstadoActivoUsuario`, `CambiarContrasena`, `RestablecerContrasenaUsuario`, `RevocarSesionesUsuario`, `Crear/Actualizar/EliminarRol`, `GuardarPermisosMatriz`.
- **Analítica, Auditoría, Informes y Papelera:** `ObtenerResumenDashboard`, `ObtenerAnalitica`, `ListarAuditoriaSeguridad` (paginada de 25, solo `admin`), `RegistrarImpresionEtiqueta`, `PrevisualizarInformeSemanal`, `EnviarInformeSemanal`, `EjecutarArchivoAutomatico`, `IniciarLimpiezaAlmacenamiento`, `RestaurarArchivoPapelera`, `EliminarArchivoPapelera`.
- **Respaldo y Reset:** `ExportarRespaldo`, `RestaurarRespaldo` (lease `30 s` + *dry-run* + snapshot + lotes de 40), `DeshacerRestauracion`, `VaciarTaller` (excluye `RegistroAuditoriaSeguridad`).

---

## 7. Endpoints HTTP y 22 Tareas Programadas

- **HTTP:**
  - `GET /healthz`: sonda de vida sin BD (`200 OK`).
  - `GET /readyz`: sonda de disponibilidad con verificación de BD (`200 OK` / `503`).
  - Rutas de autenticación / OIDC / callbacks federados.
- **22 Tareas Programadas (idempotentes):**
  1. `03:15 UTC` diaria: archivado automático de incidencias cerradas y peticiones decididas.
  2. `03:45 UTC` diaria: aviso de imágenes públicas sin usar.
  3. `04:00 UTC` diaria: envío a papelera de imágenes públicas >24 h sin vincular.
  4. `04:30 UTC` diaria: detección de blobs huérfanos en almacenamiento (lotes de 100).
  5. `04:30 UTC` diaria: reconciliación de estadísticas operativas.
  6. `04:45 UTC` diaria: expiración de caché de cuerpos/adjuntos de correo.
  7. `05:00 UTC` diaria: purga física definitiva de papelera de archivos caducada.
  8. `05:15 UTC` diaria: purga de incidencias en papelera caducadas (lotes de 100).
  9. `05:15 UTC` diaria: limpieza de cola de correo saliente >14 días.
  10. `05:30 UTC` diaria: purga de peticiones en papelera caducadas (lotes de 100).
  11. `05:45 UTC` diaria: limpieza de límites de consulta pública expirados.
  12. `05:50 UTC` diaria: limpieza de cooldown OTP >1 h.
  13. `05:55 UTC` diaria: limpieza de nonces anti-replay expirados.
  14. `06:00 UTC` diaria: limpieza de ventanas de cuota IA expiradas.
  15. `06:10 UTC` diaria: purga de copias compartidas huérfanas.
  16. `06:20 UTC` diaria: limpieza de trabajos en segundo plano >7 días.
  17. `07:00 UTC` diaria: envío programado de informe semanal.
  18. Cada `1 min`: recuperación automática de restauraciones interrumpidas (latido >30 s).
  19. Cada `15 min`: recálculo de estadísticas públicas de portada.
  20. Cada `30 min`: autoetiquetado de cabeceras de correo pendientes.
  21. Cada `30 min`: sincronización y vectorización RAG pendiente.
  22. Horaria (`:20`): sincronización de cuentas de correo corporativo activas (>50 min desde última sync, espaciado 2 s).
