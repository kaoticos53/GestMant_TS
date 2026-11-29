# 05 — Flujos End-to-End y Matriz de Eventos en Tiempo Real (`docs/specs3/`)

*Describe los flujos completos de extremo a extremo y distingue con precisión qué eventos deben difundirse en tiempo real a otros usuarios conectados frente a qué acciones se resuelven localmente.*

---

## 1. Flujos End-to-End Principales

### 1.1 Reporte Público Anónimo con Evidencia Fotográfica
1. El visitante abre `/reportar`; el cliente consulta el modo anti-bot (`turnstile | pow | none`) y catálogos públicos.
2. Si adjunta imágenes (máx. 6), solicita ticket temporal de subida (límite 30/h), sube el binario al almacén de objetos y el servidor valida tamaño y *magic bytes* antes de aceptarlo.
3. Al enviar (o sincronizar borradores offline por lotes $\le 10$), el servidor deduplica por `IdBorradorCliente`, genera `INC-XXXX` y `XXXX-XXXX`, vincula `Equipo` si hay coincidencia única, guarda la incidencia en `reported`, notifica a coordinadores, encola correos y actualiza el índice RAG.

### 1.2 Ciclo Completo: Incidencia → Petición → Compra → Recepción → Entrega → Cierre
1. **Asignación:** coordinador asigna técnico o técnico se autoasigna (`reported → assigned`).
2. **Petición de repuesto:** `CrearPeticionRepuesto` (`PET-XXXX`) vinculada a la incidencia mueve automáticamente la incidencia a `waitingParts` y notifica al técnico.
3. **Compra (si hay faltantes):** `SolicitarCompraFaltantes` crea `PeticionCompra` (`PC-XXXX`, excluyendo `discontinued`) → `CrearOrdenCompra` agrupa por proveedor en `OC-XXXX` → `RecibirOrdenCompra` suma stock (`purchase_reception`), actualiza orden y pasa la petición de repuesto a `materialReceived`.
4. **Reserva y entrega:** `AprobarPeticion` mueve `Stock → StockReservado` (`request_reserve`) → `EntregarLineasPeticion` descuenta `StockReservado`; al completarse pasa a `issued` y desbloquea la incidencia (`waitingParts → repairing`).
5. **Cierre:** `VerificarIncidencia` o `CerrarIncidencia` genera automáticamente `ParteTrabajo` (`repair`), restaura `Equipo.EstadoOperativo = operational`, cierra la incidencia (`resolved | unresolved`) y encola correo + actualización RAG.

### 1.3 Restauración de Respaldo con Validación *Dry-Run* y *Rollback* Automático
1. El administrador sube el archivo cifrado, introduce la frase de paso ($\ge 10$ caracteres) y lanza `RestaurarRespaldo`.
2. El servidor adquiere bloqueo exclusivo en `BloqueoMantenimiento`, bloqueando comandos de escritura del taller.
3. Ejecuta validación **dry-run** completa de todos los lotes (40 registros/lote) en transacción revertida antes de modificar datos productivos.
4. Guarda snapshot previo, vacía e inserta lotes renovando el latido (`LatidoEn`), y habilita ventana de deshacer. Si el proceso cae (>30 s sin latido), la tarea programada de 1 minuto revierte automáticamente al snapshot previo.

### 1.4 Buzón Corporativo → Autoetiquetado IA → Incidencia
1. La sincronización (manual o horaria) adquiere lease de 15 min, consulta carpetas/cabeceras por SOAP/IMAP y actualiza el índice RAG privado del usuario.
2. El autoetiquetado evalúa reglas deterministas locales (0 tokens) y luego clasifica lotes restantes con el modelo LLM.
3. Al abrir un mensaje, se descarga y cachea el cuerpo/adjuntos en almacén binario respetando el límite de caché del usuario.
4. `CrearIncidenciaDesdeCorreo` crea atómicamente la incidencia y la `CopiaCompartidaCorreo`.

---

## 2. Matriz de Reactividad en Tiempo Real vs. Refresco Local

| Evento de Dominio | ¿Difusión en Tiempo Real? | Destinatarios | Vistas Afectadas |
|---|:---:|---|---|
| Cambios en **Incidencia** (alta, transición, asignación, nota, documento) | **Sí** | Personal autorizado (`viewIncidents`) | Cola de incidencias, detalle, KPIs, ficha de equipo |
| Cambios en **Petición de Repuesto** (alta, aprobación, entrega, devolución) | **Sí** | Personal autorizado (`viewRequests`) | Cola de peticiones, detalle, incidencia vinculada, KPIs |
| Cambios en **Compras** (petición, orden, recepción, reversión) | **Sí** | Personal con `viewPurchasing` | Compras, inventario, peticiones cubiertas |
| Cambios en **Inventario / Stock** | **Sí** | Personal con `viewInventory` | Tabla de repuestos, detalle, KPIs |
| Cambios en **Equipos / Mantenimiento / Préstamos** | **Sí** | Personal con `viewEquipment` | Tabla de equipos, detalle, incidencias |
| Nueva **Notificación** o **Mensaje interno** | **Sí** | Usuario destinatario específico | Campana de cabecera / panel de chat |
| Progreso de **Trabajo en Segundo Plano** | **Sí** | Usuario propietario (y `admin` si es global) | Visor de trabajos, buzón, ajustes |
| Activación/fin de **Bloqueo de Mantenimiento** | **Sí** | Todos los usuarios autenticados | Banner global y panel de restauración |
| Cambios en **Roles o Permisos** | **Sí** | Usuarios afectados | Menú lateral, guardas de navegación |
| Sincronización/etiquetado de **Buzón personal** | **Sí** | Usuario propietario del buzón | Vista de buzón |
| Preferencias UI (tema, ancho barra lateral, densidad, ordenación, lente analítica, descartar alerta) | **No (Local)** | Ninguno | Sesión local del navegador |
| Previsualización de informes, búsquedas bajo demanda, pruebas de conexión SMTP/IA/Zimbra, borrador de matriz de permisos | **No (Local)** | Ninguno | Pestaña o modal activo del usuario |
| Consulta pública `/seguimiento/:codigo` | **No (Bajo demanda)** | Ninguno | Tarjeta pública de seguimiento |
