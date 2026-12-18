# SPEC-0020: Fusión Selectiva (Merge) de Copias de Seguridad

- **ID:** `SPEC-0020`
- **Título:** Fusión selectiva (Merge) de copias de seguridad con resolución de dependencias y conflictos
- **Estado:** Aceptada
- **Fecha:** 2026-12-17
- **Módulos afectados:** Dominio de copias (`src/lib/backup*`), Backend (`src/convex/workshopBackup.ts`, `src/convex/_backup/`), Ajustes del taller (`src/pages/dashboard/settings/workshopData/`).

---

## 1. Contexto y Objetivos

### Problema
Actualmente, restaurar una copia de seguridad en Pulso Taller reemplaza por completo los datos operativos del taller (`clearWorkshop`). Cuando dos instancias han trabajado de forma independiente o se desea incorporar únicamente ciertos bloques de otra instancia (por ejemplo, solo catálogos y modelos, equipos con sus catálogos, o todo excepto incidencias), no existe forma de fusionar los datos sin perder los del taller destino ni provocar colisiones falsas entre códigos secuenciales (`EQ-001`, `INC-0001`, `PET-0001`).

### En Alcance
1. Elegir entre **Restauración completa (reemplazar)** y **Fusión selectiva (merge)** al abrir una copia de seguridad válida (`v1`, `v2` o `v3`).
2. **Selector de tablas y perfiles rápidos** con **cierre transitivo automático de dependencias**:
   - Las dependencias obligatorias se incluyen y bloquean automáticamente al seleccionar una tabla hija.
   - Las dependencias opcionales se incluyen por defecto, pero el administrador puede desmarcarlas (desvinculando el campo opcional en los registros importados).
3. **Motor de identidad natural y renumeración** (Opción 1):
   - Distinguir entre identidad física real (p. ej. `model` + `serialNumber` en un **Equipo**) y código interno renumerable (`EQ-001`, `INC-0001`).
   - Unificar registros equivalentes y renumerar códigos/referencias en colisión cuando representan entidades distintas.
4. **Vista previa interactiva de conflictos (Dry-Run)** (Opción 2):
   - Mostrar al administrador, antes de escribir en base de datos, los emparejamientos detectados, las colisiones de código y el resumen de registros nuevos, permitiendo ajustar la acción por elemento (*Unificar*, *Importar como nuevo*, *Omitir*).
5. **Red de seguridad y rendimiento:**
   - Foto previa del taller y ventana de **10 minutos** para deshacer el merge (`undoRestore`).
   - Subida directa desde el navegador únicamente de los archivos `_storage` referenciados por las filas finalmente seleccionadas/importadas, manteniendo el consumo de Convex V8 por debajo de 64 MB.

### Fuera de Alcance
- Fusión automática de usuarios (`users`), credenciales de correo ni registros de `securityAuditLog` (siguen excluidos de las copias).
- Suma o recálculo automático de stock físico de repuestos al unificar un repuesto ya existente en destino.
- Edición manual campo a campo de registros individuales durante la vista previa (solo se elige la acción de resolución: *Unificar*, *Importar como nuevo* u *Omitir*).

---

## 2. Requisitos

### Requisitos Funcionales

- **`RF-001` Selector de modo y perfiles rápidos:**
  Tras desbloquear/cargar la copia, el diálogo ofrecerá elegir entre **Reemplazar todo el taller** (flujo actual) y **Fusionar con los datos actuales (Merge)**. En modo Merge mostrará perfiles rápidos:
  1. *Solo catálogos y modelos* (`catalogs`, `equipmentModels`)
  2. *Equipos y sus catálogos* (`catalogs`, `equipmentModels`, `equipment`, `manuals`)
  3. *Inventario completo* (lo anterior + `spareParts`)
  4. *Todo excepto incidencias* (maestros, peticiones, compras y mantenimientos, sin `incidents`, `incidentDocuments`, `incidentDocumentLog` ni `notifications`)
  5. *Personalizado* (selección individual por tabla).

- **`RF-002` Grafo de dependencias obligatorias y opcionales:**
  El dominio puro (`src/lib/backupMerge.ts`) declarará para cada tabla de `BACKUP_TABLES` sus dependencias `required` y `optional`:
  - **Obligatorias (bloqueadas si la hija está marcada):**
    - `incidentDocuments` → `incidents`
    - `incidentDocumentLog` → `incidents`, `incidentDocuments`
    - `requestDecisions` → `partRequests`
    - `purchaseRequests` → `spareParts`
    - `purchaseOrders` → `spareParts`, `purchaseRequests`
    - `receptions` → `purchaseOrders`, `spareParts`
    - `maintenanceRecords` → `equipment`
    - `stockMovements` → `spareParts`
    - `equipmentMovements` → `equipment`
    - `mailShares` → tabla destino correspondiente (`incidents`, `partRequests`, `equipment`, `manuals`, `purchaseOrders`, `purchaseRequests`)
  - **Opcionales (incluidas por defecto al marcar la hija, desmarcables por el usuario):**
    - `equipmentModels` → `catalogs` (`supplierId`)
    - `equipment` → `equipmentModels` (`modelId`), `catalogs` (`supplierId`)
    - `spareParts` → `catalogs` (`supplierId`), `equipment` (`compatibleWith`), `equipmentModels` (`compatibleModels`), `spareParts` (`replacementPartId`)
    - `manuals` → `equipmentModels` (`modelId`), `equipment` (`equipmentId`)
    - `incidents` → `equipment` (`equipmentId`), `catalogs` (`externalWorkshopId`), `maintenanceRecords` (`maintenanceId`)
    - `partRequests` → `equipment` (`equipmentId`), `incidents` (`incidentId`), `spareParts` (`lines[].sparePartId`)
    - `purchaseRequests` → `partRequests` (`requestId`), `catalogs` (`supplierId`), `purchaseOrders` (`orderId`)
    - `purchaseOrders` → `catalogs` (`supplierId`), `partRequests` (`lines[].requestId`)
    - `receptions` → `catalogs` (`supplierId`), `purchaseRequests` (`lines[].purchaseRequestId`), `partRequests` (`lines[].requestId`)
    - `maintenanceRecords` → `partRequests` (`requestId`)
    - `notifications` → `incidents` (`incidentId`)

  Si el usuario desmarca una dependencia opcional, las referencias hacia esa tabla en los registros importados se eliminan (`undefined`) en lugar de arrastrar la tabla padre.

- **`RF-003` Reglas de identidad natural y detección de colisiones:**
  El análisis previo (`analyzeBackupMerge`) comparará las tablas seleccionadas de la copia contra los registros actuales de la instancia destino siguiendo estas reglas (comparación normalizada con `trim` y minúsculas):
  - **`roles`:** emparejar por `key`.
  - **`catalogs`:** emparejar por par (`type`, `name`) o (`type`, `code` si existe).
  - **`equipmentModels`:** emparejar por (`brand`, `model`). Si `brand` falta en uno de los dos, solo emparejar si `model` + `name` coinciden exactamente.
  - **`equipment`:**
    1. *Mismo equipo:* si ambos tienen `serialNumber` no vacío y coinciden (`model`, `serialNumber`), se consideran el **mismo equipo** aunque difiera `code` (p. ej. `EQ-042` ↔ `EQ-001`).
    2. *Colisión de código:* si tienen el mismo `code` pero distinto `model` o distinto `serialNumber` (o alguno carece de `serialNumber`), se marcan como **colisión de código** con acción por defecto *Importar renumerando a nuevo `EQ-xxxx`*.
  - **`spareParts`:**
    1. *Mismo repuesto:* si ambos tienen `partNumber` no vacío y coincide, o si coinciden `code` + `name`.
    2. *Colisión de código:* si coincide `code` pero difiere `name` y `partNumber`, se marca como **colisión de código** con acción por defecto *Importar renumerando `code`*.
  - **`manuals`:** emparejar por (`title`, `modelId` resuelto, `equipmentId` resuelto).
  - **Entidades operativas con referencia secuencial (`incidents`, `partRequests`, `purchaseRequests`, `purchaseOrders`, `receptions`):**
    - Si su `reference` (ej. `INC-0001`, `PET-0001`, `OC-0001`) ya existe en destino, se renumera automáticamente al siguiente número libre según `referenceCounters` del destino.
    - *Excepción de idempotencia:* si además de la `reference` coinciden `createdAt` y título/descripción exactos, se propone como *Ya existente (Omitir)* en la vista previa.
  - **Tablas singleton de ajustes (`appSettings`, `publicStats`, `storageSettings`, `alertSettings`, `auditAlertSettings`, `reportSettings`, `archiveSettings`):** por defecto conservar las del destino salvo que se seleccionen explícitamente para completar/sobrescribir.

- **`RF-004` Vista previa interactiva de conflictos (Dry-Run):**
  Antes de ejecutar la escritura, una consulta/acción de análisis devuelve al cliente el plan de fusión clasificado en tres secciones:
  1. **Unificaciones detectadas (Emparejados):** lista de registros que se enlazarán a un registro ya existente en destino (`oldId -> existingTargetId`). El usuario puede cambiar cualquiera a *Importar como nuevo* (renumerando si tiene código) u *Omitir*.
  2. **Colisiones de código (Registros distintos con mismo código):** lista de colisiones donde por defecto se propone *Importar como nuevo (nuevo código)*, pudiendo el usuario cambiar a *Unificar con destino* u *Omitir*.
  3. **Nuevos sin conflicto y renumeraciones automáticas:** resumen por tabla con conteo de registros a insertar y referencias a renumerar.

- **`RF-005` Política al unificar registros existentes:**
  Cuando la decisión final para un par `(origen, destino)` es **Unificar**:
  - Se conservan todos los campos ya informados en el registro destino.
  - Los campos opcionales que estén vacíos (`undefined` o cadena vacía) en el destino se completan con el valor de la copia (tras remapear sus referencias e IDs).
  - En `spareParts`, `stock` y `reservedStock` del destino **nunca** se sobrescriben ni se suman.
  - Se registra `oldId -> existingTargetId` en `idMap` para que todas las tablas hijas importadas apunten al registro unificado.

- **`RF-006` Actualización de contadores (`referenceCounters`):**
  Al renumerar códigos/referencias (`EQ-xxxx`, `INC-xxxx`, `PET-xxxx`, `OC-xxxx`, etc.), se toma el mayor número libre entre el contador actual de destino y el máximo de los códigos existentes, actualizando `referenceCounters` en la misma operación para evitar futuras colisiones.

- **`RF-007` Subida selectiva de archivos (`_storage`):**
  El navegador subirá mediante `generateBackupUploadUrl` únicamente los archivos de `files` que sigan siendo referenciados por las filas que finalmente se van a insertar o que completan un campo vacío en un registro unificado. Los archivos de tablas excluidas o filas omitidas no se suben.

- **`RF-008` Reversibilidad del Merge (`undoRestore`):**
  Antes de aplicar el merge en base de datos se guarda la foto previa del taller (`saveSnapshot`) y se habilita la ventana de **10 minutos** para deshacer (`undoRestore`), reutilizando el mismo mecanismo de recuperación ante cortes que la restauración completa.

### Requisitos No Funcionales

- **`RNF-001` Límite de memoria en Convex (64 MB):** Toda la lógica de cálculo de dependencias y la resolución interactiva de conflictos en el cliente evitarán enviar archivos binarios en `rawJson` tanto en el análisis como en la ejecución del merge.
- **`RNF-002` Arquitectura por capas:** El grafo de dependencias, el cálculo de cierre transitivo y las reglas puras de emparejamiento/completado de campos vivirán en `src/lib/` sin importar React ni Convex (`tests/arquitectura.test.ts`).
- **`RNF-003` Seguridad y Auditoría:** Solo un administrador autenticado y activo (`assertAdminUser`) puede analizar o ejecutar un merge, dejando registro en `securityAuditLog` con el detalle de tablas fusionadas y conteos.

### Reglas de Negocio Invariantes

- **`RN-001` Integridad referencial garantizada:** Nunca se puede ejecutar un merge si falta una dependencia obligatoria de una tabla seleccionada.
- **`RN-002` Preservación del inventario físico:** Unificar un repuesto existente jamás modifica su `stock` ni su `reservedStock` actuales.
- **`RN-003` No duplicación de `reference` / `code`:** Ningún registro insertado como nuevo puede conservar un `code` o `reference` ya ocupado en destino; debe recibir un código libre.
- **`RN-004` Portabilidad entre instancias:** Todos los `v.id("users")` y referencias huérfanas de otra instancia pasan por el mismo saneamiento (`sanitizeCrossDeploymentRefs`) que la restauración completa.
- **`RN-005` Cero modificaciones parciales ante fallo de validación:** Antes de escribir filas del merge se validan los lotes y se guarda la foto previa; cualquier corte medio permite revertir al estado previo.

---

## 3. Criterios de Aceptación (Gherkin)

### `CA-001` Cierre automático de dependencias obligatorias y opcionales
```gherkin
Dado que el administrador abre una copia en modo "Fusionar"
Cuando selecciona la tabla "equipment"
Entonces el selector marca automáticamente "equipmentModels" y "catalogs" como dependencias recomendadas
Y si además selecciona "maintenanceRecords", la tabla "equipment" queda bloqueada como dependencia obligatoria mientras "maintenanceRecords" siga marcada
Y si desmarca la dependencia opcional "equipmentModels", las filas importadas de "equipment" se insertarán sin "modelId".
```

### `CA-002` Unificación de un mismo equipo con distinto código (`model` + `serialNumber`)
```gherkin
Dado que en el taller destino existe el equipo "EQ-001" (modelo "HDC-3500", serie "SN-999", sin fecha de garantía)
Y la copia contiene el equipo "EQ-042" (modelo "HDC-3500", serie "SN-999", garantía "2028-01-01") junto con una incidencia asociada a "EQ-042"
Cuando se analiza el merge de equipos e incidencias
Entonces la vista previa propone unificar "EQ-042" con "EQ-001"
Y al confirmar el merge, no se crea un segundo equipo, "EQ-001" conserva su código y completa su fecha de garantía vacía, y la incidencia importada queda enlazada a "EQ-001".
```

### `CA-003` Colisión de código entre equipos distintos
```gherkin
Dado que en el taller destino existe el equipo "EQ-001" (modelo "HDC-3500", serie "SN-111")
Y la copia contiene el equipo "EQ-001" (modelo "Yamaha CL5", serie "SN-222")
Cuando se analiza el merge de equipos
Entonces la vista previa detecta una colisión de código y propone por defecto "Importar como nuevo (EQ-002)"
Y al confirmar el merge, ambos equipos coexisten en el taller con códigos distintos y "referenceCounters" actualizado.
```

### `CA-004` Preservación de stock al unificar repuestos
```gherkin
Dado que en el taller destino existe el repuesto "AUD-01" (partNumber "XLR-3M", stock = 5)
Y la copia contiene el repuesto "REP-99" (partNumber "XLR-3M", stock = 12)
Cuando el administrador confirma la unificación de ambos repuestos
Entonces el repuesto en destino mantiene exactamente stock = 5 y código "AUD-01".
```

### `CA-005` Fusión "Todo excepto incidencias" y desvinculación opcional
```gherkin
Dado que el administrador elige el perfil "Todo excepto incidencias"
Cuando confirma el merge de una copia que contiene peticiones de repuesto vinculadas a incidencias
Entonces se excluyen "incidents", "incidentDocuments", "incidentDocumentLog" y "notifications"
Y las peticiones de repuesto importadas se insertan con un nuevo "PET-xxxx" y sin "incidentId".
```

### `CA-006` Renumeración de incidencias sin colisión de referencias
```gherkin
Dado que en el taller destino existe "INC-0001" (título "Fallo fuente")
Y la copia contiene "INC-0001" (título "Rotura cable SDI", distinta fecha)
Cuando se fusionan incidencias
Entonces la incidencia importada se inserta con referencia "INC-0002" (o el siguiente libre) y se conservan ambas.
```

### `CA-007` Reversibilidad del merge durante 10 minutos
```gherkin
Dado que el administrador ha completado un merge selectivo con éxito
Cuando pulsa "Deshacer fusión" dentro de los 10 minutos siguientes
Entonces el taller vuelve exactamente al estado previo al merge, eliminando los registros añadidos y restaurando los campos completados.
```

---

## 4. Trazabilidad Requisito → Criterio → Prueba

| Requisito | Criterio | Prueba Automatizada Propuesta |
|---|---|---|
| `RF-001`, `RF-002`, `RN-001` | `CA-001`, `CA-005` | `tests/backupMerge.test.ts`: `resuelve cierre transitivo de dependencias y desvincula opcionales desmarcadas` |
| `RF-003`, `RF-005`, `RN-002` | `CA-002`, `CA-004` | `tests/backupMerge.test.ts`: `unifica equipos por model+serialNumber completando solo campos vacíos y preserva stock` |
| `RF-003`, `RF-006`, `RN-003` | `CA-003`, `CA-006` | `tests/backupMerge.test.ts`: `renumera códigos y referencias en colisión actualizando referenceCounters` |
| `RF-004` | `CA-002`, `CA-003` | `tests/workshopBackupCard.test.tsx`: `muestra vista previa de conflictos y permite cambiar la resolución antes de fusionar` |
| `RF-007`, `RNF-001` | `CA-002` | `tests/backupMerge.test.ts`: `filtra archivos adjuntos para subir solo los referenciados por filas activas del merge` |
| `RF-008`, `RN-005` | `CA-007` | `tests/backupMergeIntegration.test.ts`: `guarda snapshot previo antes del merge y permite revertir en ventana de 10 min` |
| `RNF-002`, `RNF-003` | — | `tests/arquitectura.test.ts` y `tests/seguridad.test.ts` |

---

## 5. Checklist de Implementación

1. **Dominio puro (`src/lib/backupMerge.ts`):**
   - [ ] Definir el grafo `BACKUP_TABLE_DEPENDENCIES` (`required` y `optional`) y `MERGE_PRESETS`.
   - [ ] Implementar `resolveMergeSelection(selectedTables, optionalLinks)` para calcular tablas efectivas y dependencias bloqueadas.
   - [ ] Implementar `normalizeIdentityKey` y `detectMergePlan` (emparejamientos, colisiones de código, renumeración con contadores y filtrado de adjuntos).
   - [ ] Implementar `mergeFieldsFillEmpty(targetDoc, sourceDoc, protectedFields)` para completar campos vacíos sin pisar `stock` ni `code`.
2. **Backend Convex (`src/convex/workshopBackup.ts` y `src/convex/_backup/mergeHelpers.ts`):**
   - [ ] Añadir query/action `analyzeBackupMerge` (protegida con `assertAdminUser`) que devuelva el plan de conflictos y contadores actuales sin mutar la BD.
   - [ ] Añadir action `mergeBackup` (protegida con `assertAdminUser` + `acquireMaintenanceLease` + `saveSnapshot`) que aplique decisiones del usuario (`unify` | `create_new` | `skip`), renumere referencias, actualice `referenceCounters`, aplique `sanitizeCrossDeploymentRefs` y registre auditoría.
3. **Frontend (`src/pages/dashboard/settings/workshopData/`):**
   - [ ] Añadir selector de modo (*Reemplazar todo* / *Fusionar datos*) en el diálogo de confirmación tras abrir la copia.
   - [ ] Crear componente `MergeTableSelector` con presets y checkboxes con cierre automático de dependencias.
   - [ ] Crear componente `MergeConflictPreview` para revisar unificaciones y colisiones antes de confirmar con `FUSIONAR` / `RESTAURAR`.
   - [ ] Subir desde `useWorkshopBackupController` solo los archivos `_storage` necesarios para las filas incluidas.
4. **Tests y documentación:**
   - [ ] Añadir tests unitarios en `tests/backupMerge.test.ts` y de UI en `tests/workshopBackupCard.test.tsx`.
   - [ ] Pasar `npm run typecheck`, `npm run lint`, `tests/arquitectura.test.ts` y `tests/seguridad.test.ts`.
   - [x] Consolidar `docs/specs/0020-fusion-selectiva-backups.md` tras la aprobación.
