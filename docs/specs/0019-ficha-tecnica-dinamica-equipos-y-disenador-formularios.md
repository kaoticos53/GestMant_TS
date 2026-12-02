# SPEC-0019 — Ficha Técnica Dinámica de Equipos y Diseñador Visual de Formularios

- **ID:** `SPEC-0019`
- **Título:** Ficha técnica dinámica por modelo de equipo y diseñador visual de formularios reutilizable
- **Estado:** Aceptada
- **Fecha:** 2026-12-02
- **Módulos afectados:** `src/lib/formDesigner/` (nuevo), `src/components/form-designer/` (nuevo), `src/convex/schema.ts`, `src/convex/equipmentModels.ts`, `src/convex/equipment.ts`, `src/pages/dashboard/equipment/`, `src/pages/dashboard/settings/` (pestaña `models`)

---

## 1. Contexto y Objetivos

### Problema que resuelve
Cada **equipo** del taller pertenece a un modelo con características técnicas heterogéneas (potencia, voltaje, firmware, direccionamiento IP, entradas/salidas, módulos internos, etc.) que no encajan en columnas fijas universales. Se necesita almacenar esta ficha técnica en formato JSON estructurado por equipo, gobernada por una plantilla definida a nivel de **modelo de equipo**, y dotar al personal autorizado de un **diseñador visual de formularios** sencillo, intuitivo, modular y reutilizable en otros módulos futuros de la aplicación.

### En Alcance (In Scope)
1. **Núcleo puro (`src/lib/formDesigner/`):**
   - Definición tipada de `FormTemplate` y `FormFieldDefinition` (sin `any`, usando *Discriminated Unions*).
   - Tipos de campo soportados en v1: `text`, `textarea`, `number` (con unidad opcional), `select`, `multiselect`, `boolean`, `date`, `url`, `email`, `section` (separador visual) y `repeater` (campos repetibles / sub-tablas como array de objetos con sub-campos).
   - Reglas de validación (`required`, `minLength`, `maxLength`, `min`, `max`, `step`, `decimals`, `pattern` con presets seguros y regex acotada, límites min/max de filas en `repeater`) y visibilidad condicional simple (`visibleWhen`).
   - Motor de validación puro `validateDynamicForm(template, values)` ejecutado tanto en cliente como en servidor (Convex).
2. **Diseñador Visual Modular (`src/components/form-designer/FormDesigner.tsx`):**
   - Totalmente desacoplado de `equipment` y `Convex`.
   - Interfaz en 3 paneles: Paleta de campos (izquierda), Lienzo WYSIWYG con reordenación/duplicado/ancho y modo *"Probar formulario"* (centro), e Inspector de propiedades y validaciones (derecha).
   - Clonación desde otra plantilla existente y **4 presets iniciales** (*Eléctrico*, *Audio/Vídeo*, *Red*, *General*).
3. **Renderizador Dual (`src/components/form-designer/DynamicFormRenderer.tsx`):**
   - Modo lectura (cuadrícula clave-valor con unidades, badges y sub-tablas) y modo edición validada.
   - Bloque colapsable *"Datos históricos fuera de plantilla"* cuando existen claves guardadas que ya no están en la plantilla actual, con opción de limpieza al guardar.
4. **Integración en Modelos y Equipos:**
   - Edición de `specsTemplate` en `equipmentModels` desde **Ajustes → Modelos** y acceso directo desde la pestaña **"Ficha técnica"** de `EquipmentDetailSheet` cuando el modelo carezca de plantilla.
   - Edición de `customSpecs` en `equipment` desde `EquipmentDetailSheet` (nueva pestaña **"Ficha técnica"**).

### Fuera de Alcance (Out of Scope en esta fase)
- Indexación de búsqueda Full-Text o filtros avanzados en tabla principal por campos dinámicos internos del JSON.
- Creación de la tabla independiente `formTemplates` para otros módulos (se mantiene el diseño desacoplado para poder extraerla en una fase posterior).
- Uso del diseñador en Incidencias, Repuestos o Checklists de Mantenimiento (queda preparado para ello, pero no se cablea aún).

---

## 2. Requisitos

### Requisitos Funcionales (`RF`)
- **`RF-001` (Esquema por modelo):** Cada `equipmentModels` podrá almacenar opcionalmente `specsTemplate` (`version`, `layout`, `fields[]`, `updatedAt`, `updatedBy`).
- **`RF-002` (Datos por equipo):** Cada `equipment` podrá almacenar opcionalmente `customSpecs` (`templateVersion`, `values`).
- **`RF-003` (Tipos de campo y sub-tablas):** El diseñador y el renderizador soportarán `text`, `textarea`, `number`, `select`, `multiselect`, `boolean`, `date`, `url`, `email`, `section` y `repeater` (sub-tabla de filas repetibles con sub-campos escalares).
- **`RF-004` (Validaciones y visibilidad condicional):** Cada campo admitirá validaciones acordes a su tipo y una regla opcional `visibleWhen` (`fieldKey`, `operator`: `equals | notEquals | isTruthy`, `value`). Los campos ocultos por `visibleWhen` no exigirán validación `required` al guardar.
- **`RF-005` (Clonación y presets):** El diseñador permitirá inicializar o reemplazar el borrador desde 4 presets predefinidos (*Eléctrico*, *Audio/Vídeo*, *Red*, *General*) o clonando `specsTemplate` desde otro modelo existente.
- **`RF-006` (Modo prueba en diseñador):** El diseñador incluirá un conmutador *Editar / Probar formulario* para validar en vivo las reglas configuradas antes de guardar la plantilla.
- **`RF-007` (Pestaña Ficha Técnica en Equipos):** `EquipmentDetailSheet` incorporará la pestaña *"Ficha técnica"* con `<DynamicFormRenderer />` en lectura y edición en línea.
- **`RF-008` (Preservación de datos históricos):** Si se edita la plantilla del modelo o se cambia el `modelId` del equipo, los valores compatibles por `key` se conservan y los restantes se muestran en *"Datos históricos fuera de plantilla"* con acción explícita para limpiarlos.

### Requisitos No Funcionales (`RNF`)
- **`RNF-001` (Pureza arquitectónica):** `src/lib/formDesigner/` no importará `react`, `react-dom` ni `convex/*` (`tests/arquitectura.test.ts`).
- **`RNF-002` (Sin dependencias externas):** Implementado íntegramente con Radix UI, Tailwind CSS v4 y APIs nativas del navegador (drag-and-drop HTML5 + controles de teclado `↑`/`↓`).
- **`RNF-003` (Seguridad y límites):** Tamaño máximo de `specsTemplate` (`64 KB`) y `customSpecs` (`64 KB`); prohibido `eval()`, `new Function()` o HTML crudo; las expresiones `pattern` tendrán longitud máxima (`<= 128` caracteres) y compilación segura capturando excepciones.
- **`RNF-004` (Tipado estricto):** Cero usos de `any`.

### Reglas de Negocio (`RN`)
- **`RN-001` (Segregación de permisos):**
  - Diseñar, clonar o modificar `specsTemplate` en `equipmentModels` requiere rol de coordinación (`admin` o `manager`).
  - Rellenar o modificar `customSpecs` en `equipment` requiere capacidad `manageEquipment`.
  - Consultar la pestaña *"Ficha técnica"* requiere `viewEquipment`.
- **`RN-002` (Unicidad de claves):** Dentro de un mismo `FormTemplate` (y dentro de cada `repeater`), todas las claves `key` de campos de datos deben ser únicas y cumplir el formato slug `^[a-z][a-z0-9_]{0,63}$`.
- **`RN-003` (Validación en servidor):** Toda mutación que guarde `customSpecs` ejecutará `validateDynamicForm(model.specsTemplate, values)` en Convex antes de persistir, rechazando con error tipado si algún campo visible incumple sus reglas.
- **`RN-004` (Bloqueo de mantenimiento):** Las mutaciones de `specsTemplate` y `customSpecs` usarán `secureMutation` respetando el bloqueo global de `workshopMaintenance`.

---

## 3. Criterios de Aceptación (Gherkin)

### `CA-001`: Diseño de plantilla con sub-tabla y validaciones por coordinador
- **Dado** un usuario con rol `manager` en **Ajustes → Modelos** editando un modelo existente
- **Cuando** añade un campo `number` con unidad `"W"` y rango `100..5000`, un campo `repeater` llamado `"Entradas de vídeo"` con sub-campos `tipo` (`select`) y `cantidad` (`number`), prueba el formulario y guarda
- **Entonces** `equipmentModels.specsTemplate` se persiste con `version = 1` y el diseñador confirma el guardado sin errores.

### `CA-002`: Restricción de diseño de plantillas para técnico sin coordinación
- **Dado** un usuario con rol `technician` que posee `manageEquipment` pero no pertenece a `admin`/`manager`
- **Cuando** intenta invocar la mutación de guardar `specsTemplate` o abrir el diseñador desde un modelo
- **Entonces** la UI oculta la acción de diseñar plantilla y el backend rechaza cualquier intento directo con error de autorización.

### `CA-003`: Edición y validación de ficha técnica en equipo
- **Dado** un equipo cuyo modelo tiene `specsTemplate` con campo obligatorio `potencia_w` (`100..5000`)
- **Cuando** un usuario con `manageEquipment` abre `EquipmentDetailSheet` → *"Ficha técnica"*, edita e introduce `potencia_w = 50`
- **Entonces** el renderizador bloquea el guardado mostrando el error de rango en el campo, y si se fuerza la petición al servidor, `validateDynamicForm` la rechaza sin modificar `equipment.customSpecs`.

### `CA-004`: Visibilidad condicional (`visibleWhen`)
- **Dado** una plantilla donde `ip_gestion` es `required` solo cuando `tiene_red == true`
- **Cuando** el usuario guarda el equipo con `tiene_red = false` y `ip_gestion` vacío
- **Entonces** el guardado tiene éxito sin exigir `ip_gestion`.

### `CA-005`: Evolución de plantilla y cambio de modelo conservando datos históricos
- **Dado** un equipo con `customSpecs` que contiene `{ potencia_w: 1200, lampara_modelo: "UHP-240" }` y una plantilla actualizada donde se elimina `lampara_modelo` (o se cambia el `modelId` del equipo)
- **Cuando** se abre la pestaña *"Ficha técnica"* del equipo
- **Entonces** `potencia_w` sigue mostrándose en el formulario activo y `lampara_modelo` aparece en *"Datos históricos fuera de plantilla"* sin pérdida silenciosa de datos, permitiendo limpiarlo al editar.

### `CA-006`: Clonación de plantilla desde otro modelo
- **Dado** un modelo destino sin plantilla y un modelo origen con `specsTemplate` configurada
- **Cuando** un coordinador pulsa *"Clonar desde modelo"* y selecciona el modelo origen
- **Entonces** el diseñador carga una copia independiente de los campos lista para personalizar y guardar con `version = 1`.

---

## 4. Trazabilidad Requisito → Criterio → Prueba

| Requisito | Criterio de Aceptación | Test Automatizado Propuesto |
|---|---|---|
| `RF-001`, `RN-002` | `CA-001` | `tests/formDesigner.test.ts` (`valida unicidad de claves y estructura de plantilla`) |
| `RN-001` | `CA-002` | `tests/seguridad.test.ts` / `tests/equipmentSpecsAuth.test.ts` |
| `RF-002`, `RF-003`, `RN-003` | `CA-003` | `tests/formDesigner.test.ts` (`valida escalares, repeater y errores por clave`) |
| `RF-004` | `CA-004` | `tests/formDesigner.test.ts` (`omite required en campos ocultos por visibleWhen`) |
| `RF-008` | `CA-005` | `tests/formDesigner.test.ts` (`particiona valores vigentes vs datos históricos`) |
| `RF-005` | `CA-006` | `tests/formDesigner.test.ts` (`clona plantilla sin mutar el origen`) |
| `RNF-001` | — | `tests/arquitectura.test.ts` (`src/lib/formDesigner sin imports React/Convex`) |

---

## 5. Checklist de Implementación

1. [ ] Crear `src/lib/formDesigner/` (`types.ts`, `presets.ts`, `validation.ts`, `migration.ts`, `index.ts`) con cobertura completa en `tests/formDesigner.test.ts`.
2. [ ] Extender `src/convex/schema.ts` añadiendo `specsTemplate` en `equipmentModels` y `customSpecs` en `equipment`, y ejecutar `npx convex codegen`.
3. [ ] Implementar mutaciones/validaciones en `src/convex/equipmentModels.ts` (solo `admin`/`manager`) y `src/convex/equipment.ts` (`manageEquipment` + `validateDynamicForm`).
4. [ ] Construir `src/components/form-designer/` (`FormDesigner.tsx`, paleta, lienzo, inspector, editor de `repeater`, selector de presets/clonación y `DynamicFormRenderer.tsx`).
5. [ ] Integrar el diseñador en **Ajustes → Modelos** y la pestaña **"Ficha técnica"** en `EquipmentDetailSheet` (incluyendo acceso directo a diseñar plantilla si falta y bloque de datos históricos).
6. [ ] Ejecutar `npm run typecheck`, `npx vitest run tests/formDesigner.test.ts`, `npx vitest run tests/arquitectura.test.ts` y `npx vitest run tests/seguridad.test.ts`.
