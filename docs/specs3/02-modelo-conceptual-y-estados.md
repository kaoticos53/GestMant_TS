# 02 — Modelo Conceptual de Datos y Máquinas de Estado (`docs/specs3/`)

*Modelo agnóstico de motor de persistencia (implementable en SQL, NoSQL transaccional o almacenamiento híbrido). Define tipos abstractos, relaciones, políticas de integridad referencial, índices y máquinas de estado.*

---

## 1. Sistema de Tipos Abstractos y Política de Integridad

- **`ID`**: identificador único universal opaco.
- **`FechaHoraUTC`**: instante temporal con precisión de milisegundos en UTC.
- **`Entero`**: número entero con signo de 64 bits.
- **`Decimal(2)`**: valor numérico exacto con 2 decimales (importes monetarios).
- **`Texto(n)` / `TextoLargo`**: cadena UTF-8 acotada o ilimitada.
- **`Booleano`**: verdadero / falso.
- **`BlobRef`**: referencia a objeto binario en almacén externo.
- **`Vector(1024)`**: vector numérico de punto flotante de 1024 dimensiones.
- **Políticas de Borrado Referencial:**
  - `Cascada`: elimina registros dependientes sin entidad propia.
  - `Restringido`: impide borrar la entidad padre si existen referencias históricas o activas.
  - `AnularReferencia`: establece la clave foránea a nulo manteniendo el historial.
- **Fuente Única de Verdad:** los nombres y códigos visibles de entidades relacionadas (técnicos, repuestos, equipos, proveedores) se resuelven dinámicamente mediante su relación referencial, conservando instantáneas estáticas *únicamente* donde el dominio exige congelación histórica (equipos enviados a taller externo y líneas de órdenes/recepciones comerciales).

---

## 2. Enumeraciones de Dominio

- **`RolSistema`**: `admin | manager | technician | guest`.
- **`PrioridadPeticion`**: `urgent | normal | low`.
- **`PrioridadIncidencia`**: `low | medium | high | urgent`.
- **`SeveridadIncidencia`**: `low | medium | high | critical`.
- **`EstadoIncidencia`**: `reported | assigned | workshop | waitingParts | repairing | externalRepair | resolved | unresolved`.
- **`EstadoPeticion`**: `pending | approved | rejected | issued | onHold | returned | cancelled | pendingSupplierQuote | materialReceived`.
- **`EstadoPeticionCompra`**: `pending | ordered | received | cancelled`.
- **`EstadoOrdenCompra`**: `pending | partial | completed | cancelled`.
- **`AccionDocumento`**: `attached | edited | replaced | removed`.
- **`EstadoPresupuestoExterno`**: `awaiting_quote | accepted | declined`.
- **`EstadoCicloRepuesto`**: `active | low_availability | discontinued`.
- **`EstadoOperativoEquipo`**: `operational | in_workshop | external_repair | loaned | decommissioned`.
- **`MotivoDecision`**: `outOfScope | noBudget | duplicated | incompatibleModel | partObsolete | stockPending | incidentClosed | requestCancelled | materialReturned | materialPartiallyReturned | materialDelivered | materialPartiallyDelivered | pendingExternalQuote | other`.
- **`CicloVidaRegistro`**: `active | archived | trashed`.
- **`FaseRestauracion`**: `saving | clearing | inserting | completed`.

---

## 3. Catálogo Completo de Entidades (`58` entidades de dominio)

### 3.1 Usuarios y RBAC
1. **`Usuario`**: `Id`, `Nombre?`, `ImagenUrl?`, `Email?` (único), `EmailVerificadoEn?`, `EsAnonimo`, `Cargo?`, `Ubicacion?`, `Telefono?`, `Activo`, `ExcluirBuzonIA`, `AnchoBarraLateral?`, `BarraLateralColapsada?`, `AlertaDescartada?` (`{ MargenDias, Referencias[] }`).
2. **`Rol`**: `Id`, `Clave` (única), `Etiqueta`, `Descripcion`, `Tipo` (`system | custom`), `Permisos` (mapa `Capacidad → Booleano`), `CreadoEn`, `ActualizadoEn`, `ActualizadoPorId?` (`AnularReferencia`).
3. **`AsignacionRolUsuario`** *(relación M:N)*: `UsuarioId` (`Cascada`), `RolId` (`Restringido`).

### 3.2 Catálogos, Equipos y Mantenimiento
4. **`ElementoCatalogo`**: `Id`, `Tipo` (`brand | equipmentLocation | partLocation | location | supplier | position | partCategory | externalWorkshop`), `Nombre`, `NombreNormalizado` (único por `Tipo`), `Direccion?`, `Contactos[]?`, `Notas?`, `CreadoEn`, `ActualizadoEn`.
5. **`ModeloEquipo`**: `Id`, `Marca?`, `Modelo`, `Nombre`, `Categoria?`, `IntervaloMantenimientoDias?`, `ProveedorPorDefectoId?` (`AnularReferencia`), `Descripcion?`, `CreadoEn`, `ActualizadoEn`.
6. **`Equipo`**: `Id`, `ModeloId?` (`AnularReferencia`), `Codigo?` (único), `Marca?`, `Nombre`, `Modelo`, `Ubicacion?`, `Descripcion?`, `NumeroSerie?`, `ProveedorId?` (`AnularReferencia`), `FechaCompra?`, `FechaBaja?`, `FinGarantia?`, `IntervaloMantenimientoDias?`, `EstadoOperativo` (`EstadoOperativoEquipo`), `PrestamoActual?` (`{ Prestatario, Ubicacion?, PrestadoEn, DevolucionPrevistaEn?, Notas? }`), `CreadoEn`, `ActualizadoEn`. *Índice de texto completo en `Nombre` y `Modelo`.*
7. **`ParteTrabajo`** *(Mantenimiento)*: `Id`, `EquipoId` (`Restringido`), `Tipo` (`repair | preventive`), `Titulo`, `Descripcion?`, `RealizadoEn`, `Tecnico?`, `PeticionId?` (`AnularReferencia`), `CreadoEn`, `ActualizadoEn`.
8. **`MovimientoEquipo`**: `Id`, `EquipoId` (`Restringido`), `Tipo` (`created | location_change | decommission | reactivation | loan_out | loan_return`), `UbicacionOrigen?`, `UbicacionDestino?`, `Prestatario?`, `DevolucionPrevistaEn?`, `Nota?`, `ActorId?` (`AnularReferencia`), `CreadoEn`.

### 3.3 Inventario de Repuestos
9. **`Repuesto`**: `Id`, `Codigo` (único), `Nombre`, `Descripcion?`, `Categoria`, `Unidad`, `Stock` (`Entero`), `StockReservado` (`Entero`), `StockMinimo` (`Entero`), `Ubicacion?`, `ProveedorId?` (`AnularReferencia`), `NumeroParte?`, `PrecioUnitario?` (`Decimal(2)`), `UrlCompra?`, `EstadoCiclo` (`EstadoCicloRepuesto`), `RepuestoReemplazoId?` (`AnularReferencia`), `NotaDescatalogado?`, `CreadoEn`, `ActualizadoEn`. *Texto completo en `Nombre` filtrable por `Categoria`.*
10. **`CompatibilidadRepuestoEquipo` / `CompatibilidadRepuestoModelo`** *(relaciones M:N)*: `RepuestoId` (`Cascada`), `EquipoId` / `ModeloEquipoId` (`Cascada`).
11. **`MovimientoStock`**: `Id`, `RepuestoId` (`Restringido`), `Tipo` (`initial | manual_adjust | request_reserve | request_return | purchase_reception | damage | supplier_return | loss | inventory_count | salvage`), `StockAnterior`, `Delta`, `StockNuevo`, `Motivo?`, `Referencia?`, `ActorId?` (`AnularReferencia`), `CreadoEn`.

### 3.4 Incidencias, Documentos y Notas
12. **`Incidencia`**: `Id`, `Referencia` (única, `INC-XXXX`), `CodigoPublico?` (único), `IdBorradorCliente?` (único), `NombreReportante`, `RolReportante?`, `EmailReportante?`, `Ubicacion?`, `TipoEquipo?`, `Modelo?`, `NumeroSerie?`, `Descripcion`, `ReportadaEn`, `Prioridad` (`PrioridadIncidencia`), `NotaPrioridad?`, `PrioridadCambiadaEn?`, `Severidad?`, `Estado` (`EstadoIncidencia`), `EquipoId?` (`Restringido`), `AsignadoId?` (`AnularReferencia`), `AsignadoTallerId?` (`AnularReferencia`), `ReparacionExterna?` (instantánea del equipo, empresa/taller externo, RMA, coste `Decimal(2)`, `EstadoPresupuestoExterno`, albarán `BlobRef`), `IncidenciaPadreId?` (`AnularReferencia`), `Notas?`, `NotaResolucion?`, `NotaUsuario?`, `CerradaEn?`, `ParteTrabajoId?` (`AnularReferencia`), `CicloVida` (`CicloVidaRegistro`), `ArchivadaEn?`, `ArchivadaPor?`, `EliminadaEn?`, `EliminadaPor?`, `MotivoEliminacion?`, `PurgarEn?`, `EstadoCorreoEnviado?`, `CorreoEnviadoEn?`, `ErrorCorreo?`, `EstadoStaffNotificado?`, `CreadoEn`, `ActualizadoEn`. *Texto completo en `Descripcion`.*
13. **`EntradaHistorialIncidencia`**: `Id`, `IncidenciaId` (`Cascada`), `Estado`, `EstadoAnterior?`, `En`, `Por?`, `Nota?`, `IncidenciaVinculadaId?`.
14. **`NotaCicloIncidencia`**: `Id`, `IncidenciaId` (`Cascada`), `Nota`, `Autor`, `AutorId?`, `CreadoEn`, `EditadoEn?`, `Versiones[]?`, `EliminadoEn?`, `EliminadoPor?`, `RestauradoEn?`, `RestauradoPor?`.
15. **`DocumentoIncidencia`**: `Id`, `IncidenciaId` (`Cascada`), `Nombre`, `BlobId?` (`BlobRef`), `Nota?`, `Autor?`, `CreadoEn`.
16. **`LogDocumentoIncidencia`**: `Id`, `IncidenciaId` (`Cascada`), `DocumentoId` (`Cascada`), `Accion` (`AccionDocumento`), `Nombre`, `NombreAnterior?`, `ActorId` (`Restringido`), `En`.

### 3.5 Peticiones de Repuesto y Compras
17. **`PeticionRepuesto`**: `Id`, `Referencia` (única, `PET-XXXX`), `SolicitanteNombre`, `SolicitanteId?` (`AnularReferencia`), `EquipoSolicitante?`, `Prioridad` (`PrioridadPeticion`), `Estado` (`EstadoPeticion`), `EquipoId?` (`Restringido`), `IncidenciaId?` (`AnularReferencia`), `Descripcion?`, `Notas?`, `NotaDecision?`, `Decision?`, `DecididaPor?`, `DecididaEn?`, `EntregadaEn?`, `NotaEntrega?`, `DevueltaEn?`, `NotaDevolucion?`, `EnEsperaDesde?`, `NotaEspera?`, `EstadoPrevioEspera?`, `CanceladaEn?`, `NotaCancelacion?`, `PresupuestoSolicitadoEn?`, `CicloVida` (`CicloVidaRegistro`), `ArchivadaEn?`, `EliminadaEn?`, `PurgarEn?`, `CreadoEn`.
18. **`LineaPeticionRepuesto`**: `Id`, `PeticionId` (`Cascada`), `RepuestoId` (`Restringido`), `Cantidad`, `CantidadEntregada?`, `EntregadaEn?`, `CantidadDevuelta?`, `DevueltaEn?`.
19. **`AdjuntoPeticionRepuesto`**: `Id`, `PeticionId` (`Cascada`), `BlobId` (`BlobRef`), `Nombre`, `Tipo` (`image | document`).
20. **`DecisionPeticion`**: `Id`, `PeticionId` (`Cascada`), `Actor`, `Nota?`, `Decision?`, `En`.
21. **`PeticionCompra`**: `Id`, `Referencia` (única, `PC-XXXX`), `PeticionRepuestoId?` (`AnularReferencia`), `RepuestoId` (`Restringido`), `Codigo`, `Nombre`, `Unidad`, `Cantidad`, `ProveedorId?` (`Restringido`), `ProveedorNombre`, `Estado` (`EstadoPeticionCompra`), `Motivo` (`noStock | newPart | minStock | other`), `Notas?`, `OrdenCompraId?` (`AnularReferencia`), `SolicitadaEn`, `SolicitadaPor`, `OrdenadaEn?`, `RecibidaEn?`, `CanceladaEn?`, `NotaCancelacion?`, `CreadoEn`.
22. **`OrdenCompra`**: `Id`, `Referencia` (única, `OC-XXXX`), `ProveedorId?` (`Restringido`), `ProveedorNombre`, `Estado` (`EstadoOrdenCompra`), `OrdenadaEn`, `OrdenadaPor`, `CodigoSolicitud?`, `Notas?`, `CompletadaEn?`, `CanceladaEn?`, `NotaCancelacion?`, `CreadoEn`, `ActualizadoEn`.
23. **`LineaOrdenCompra`**: `Id`, `OrdenCompraId` (`Cascada`), `PeticionCompraId` (`Restringido`), `PeticionRepuestoId?`, `RepuestoId` (`Restringido`), `Codigo`, `Nombre`, `Unidad`, `Cantidad`, `CantidadRecibida`, `Nota?`.
24. **`RecepcionCompra`**: `Id`, `OrdenCompraId` (`Restringido`), `ReferenciaOrden`, `ProveedorId?` (`Restringido`), `Lineas[]` (`{ RepuestoId, Codigo, Nombre, Cantidad }`), `Albaran?` (`{ BlobId, Nombre, Tipo }`), `Nota?`, `RecibidoPor`, `RecibidoEn`, `RevertidaEn?`, `RevertidaPor?`, `NotaReversion?`.

### 3.6 Manuales, Mensajería, Notificaciones y Buzón de Correo
25. **`Manual`**: `Id`, `Titulo`, `TipoContenido` (`file | note`), `CategoriaEquipo`, `Marca?`, `Modelo?`, `ModeloId?` (`AnularReferencia`), `EquipoId?` (`AnularReferencia`), `BlobId?` (`BlobRef`), `NombreArchivo?`, `TipoMIME?`, `TamanoBytes?`, `Notas?`, `AutorId?` (`AnularReferencia`), `Historial[]?`, `CreadoEn`, `ActualizadoEn`. *Texto completo en `Titulo`.*
26. **`Notificacion`**: `Id`, `UsuarioId` (`Cascada`), `Texto`, `Leida`, `IncidenciaId?` (`AnularReferencia`), `CreadoEn`.
27. **`MensajeInterno`**: `Id`, `RemitenteId` (`Restringido`), `DestinatarioId` (`Restringido`), `Texto`, `Leido`, `LeidoEn?`, `CreadoEn`.
28. **`CuentaCorreo`**: `Id`, `UsuarioId` (`Cascada`), `Email`, `UrlServidor`, `SecretoCifrado?`, `PistaSecreto?`, `TokenCifrado?`, `TokenExpiraEn?`, `Estado` (`disconnected | connected | reauthRequired | error`), `Habilitada`, `LimiteCacheBytes`, `DiasRetencionCache`, `CacheBytes`, `UltimaSyncEn?`, `UltimaSyncOkEn?`, `LeaseSyncHasta?`, `UltimoErrorSync?`, `CreadoEn`, `ActualizadoEn`.
29. **`CarpetaCorreo`**: `Id`, `UsuarioId` (`Cascada`), `CuentaId` (`Cascada`), `IdRemoto`, `IdPadreRemoto?`, `Nombre`, `Ruta`, `Tipo?`, `EsCorreo`, `SyncHabilitada`, `NoLeidos`, `Total`, `Tamano`, `TokenSync?`, `UltimaSyncEn?`, `UltimoError?`, `Orden`, `Oculta?`.
30. **`CabeceraCorreo`**: `Id`, `UsuarioId` (`Cascada`), `CuentaId` (`Cascada`), `CarpetaRemotaId`, `MensajeId`, `ConversacionId?`, `Asunto`, `RemitenteNombre`, `RemitenteEmail`, `ResumenDestinatarios?`, `Fecha`, `Tamano`, `Banderas`, `TieneAdjuntos`, `Extracto`, `EstadoCuerpo` (`none | cached | tooLarge | error`), `CacheadoEn?`, `UltimoAccesoEn?`, `EliminadoRemotoEn?`, `Etiquetas[]?`, `OrigenEtiqueta?` (`rule | ai_headers | ai_body | manual`), `ConfianzaEtiqueta?`, `MotivoEtiqueta?`, `EtiquetadoEn?`.
31. **`CuerpoCorreo`** y **`AdjuntoCorreo`**: almacenamiento en caché del cuerpo MIME y adjuntos en `BlobRef` vinculados por `(UsuarioId, CuentaId, MensajeId)` (`Cascada`).
32. **`ReglaEtiquetadoCorreo`**: `Id`, `UsuarioId` (`Cascada`), `Nombre`, `Habilitada`, `Prioridad`, `ModoCoincidencia` (`all | any`), `Condiciones[]`, `Etiquetas[]`, `CreadoEn`, `ActualizadoEn`.
33. **`CopiaCompartidaCorreo`**: `Id`, `MensajeOrigenId?`, `EmailOrigen?`, `TipoDestino` (`incident | request | equipment | manual | purchaseOrder | purchaseRequest`), `DestinoId`, `ReferenciaDestino?`, `Modo` (`summary | original`), `Asunto?`, `Remitente?`, `EnviadoEn`, `Resumen?`, `Texto?`, `Html?`, `EmlBlobId?`, `Adjuntos[]?`, `CompartidoPorId` (`Restringido`), `CompartidoEn`, `IdClienteComparticion?`, `DestinoEliminadoEn?`, `PurgarHuerfanaEn?`, `ContenidoPurgadoEn?`, `MotivoPurga?` (`manual | destination | orphan | reset`).

### 3.7 Configuración, Control de Tasa, Correo Saliente, Almacenamiento, IA y Auditoría
34-40. **Configuración por Sección:** `ConfigApp`, `ConfigTaller`, `ConfigAlmacenamiento` (`DiasRetencionPapelera`), `ConfigAlertas` (`DiasMargen`, `ClavesRoles[]`), `ConfigAlertasAuditoria`, `ConfigInformes` (`Habilitado`, `DiaSemana`, `ClavesRoles[]`), `ConfigArchivo` (`Habilitado`, `MesesAntiguedad`).
41-43. **Contadores y Límites Anti-Abuso:** `ContadorReferencia` (`Tipo` único, `UltimoValor`), `LimiteConsultaPublica` (`Codigo`, `InicioVentana`, `Conteo`), `LimiteEnvioOTP` (`Email`, `UltimoEnvioEn`), `RetoPublicoUsado` (`Clave`, `ExpiraEn`).
44-48. **Almacenamiento y Papelera:** `EstadisticaPublica` (`Equipos`, `Repuestos`, `IncidenciasAbiertas`, `CerradasUltimoMes`, `TiempoMedioResolucionMin?`, `CalculadoEn`), `SubidaReportePublico` (`Ticket`, `BlobId?`, `CreadoEn`, `ReclamadoEn?`), `EjecucionLimpieza`, `PurgaSubidasReporte`, `ArchivoPapelera` (`BlobId`, `Tamano`, `Origen`, `EliminadoEn`, `PurgarEn`, `Conservado`).
49-52. **Correo Saliente:** `ConfigCorreoSaliente` (proveedor, credenciales cifradas AES-256-GCM, roles notificables), `LogCorreo`, `BuzonSandboxCorreo`, `ColaSalidaCorreo` (`Estado`: `retrying | failed | sent | discarded`, `Intentos`, `MaxIntentos`, `ProximoReintentoEn?`).
53-56. **Inteligencia Artificial y RAG:** `ConfigIA` (modelo chat/visión/embeddings, credenciales cifradas, presupuesto mensual, cuotas por hora, parámetros por tarea), `LimiteUsoIA`, `LogUsoIA`, `FragmentoConocimientoIA` (`Ambito`: `shared | mailbox`, `PropietarioId?`, `Modulo`, `EntidadId`, `TextoCompacto`, `Vector(1024)` + índice de texto completo), `HechoMemoriaIA`.
57-61. **Auditoría, Respaldo y Trabajos:** `RegistroAuditoriaSeguridad` (**estrictamente inmutable / append-only**), `InformeSemanal`, `SnapshotRestauracion`, `BloqueoMantenimiento` (`Tipo`: `restore | reset`, `PropietarioId`, `Token`, `LatidoEn`), `TrabajoSegundoPlano` (`UsuarioId`, `Tipo`, `Estado`, `Procesados`, `Total?`, `DedupeKey?`, `ResultadoBlobId?`).

---

## 4. Máquinas de Estado

### 4.1 Incidencias
| Transición | Orígenes Válidos | Destino |
|---|---|---|
| `Asignar` | `reported`, `assigned` | `assigned` |
| `Autoasignar` | `reported` | `assigned` |
| `VerificarEnSitio` | `assigned`, `repairing` | `resolved` |
| `VerificarEnTaller` | `assigned`, `repairing` | `workshop` |
| `VerificarSinResolucion` | `assigned`, `repairing` | `unresolved` |
| `ReasignarTaller` | `workshop`, `waitingParts`, `repairing` | *(mantiene estado)* |
| `EsperarRepuestos` | `assigned`, `workshop`, `repairing` | `waitingParts` |
| `RepuestosRecibidos` | `waitingParts` | `repairing` |
| `RepuestosResueltosEnSitio` | `waitingParts` | `assigned` |
| `RepuestosResueltosEnTaller` | `waitingParts` | `workshop` |
| `EnviarAExterno` | `assigned`, `workshop`, `repairing` | `externalRepair` |
| `RetornarDeExterno` | `externalRepair` | `workshop` |
| `CerrarResuelta` | `workshop`, `repairing`, `externalRepair` | `resolved` |
| `CerrarSinResolucion` | `workshop`, `repairing`, `externalRepair` | `unresolved` |
| `Reabrir` | `resolved`, `unresolved` | `workshop` |

### 4.2 Peticiones de Repuesto
| Transición | Orígenes Válidos | Destino |
|---|---|---|
| `Aprobar` | `pending`, `materialReceived` | `approved` |
| `Rechazar` | `pending` | `rejected` |
| `PonerEnEspera` | `pending`, `approved`, `pendingSupplierQuote` | `onHold` |
| `Reanudar` | `onHold` | `EstadoPrevioEspera ?? pending` |
| `Entregar` | `approved` | `issued` |
| `DevolverMaterial` | `issued` | `returned` |
| `Cancelar` | `pending`, `onHold`, `pendingSupplierQuote` | `cancelled` |
| `SolicitarPresupuesto` | `pending`, `onHold` | `pendingSupplierQuote` |
| `RecibirMaterial` | `pending`, `onHold`, `pendingSupplierQuote` | `materialReceived` |
| `RevertirAprobacion` | `approved` | `pending` |

### 4.3 Compras
- **Petición de Compra:** `Ordenar`: `pending → ordered` · `Desordenar`: `ordered → pending` · `Cancelar`: `pending → cancelled` · `Recibir`: `ordered | pending → received`.
- **Orden de Compra:** `Recibir`: `pending | partial → partial | completed` · `Cancelar`: `pending | partial → cancelled`.
