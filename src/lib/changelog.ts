/**
 * Módulo de dominio puro para la bitácora de cambios (Changelog) de Pulso Taller.
 *
 * Invariante de arquitectura: Este módulo NO debe importar React ni Convex.
 * Respeta estrictamente el Vocabulario Ubicuo (GLOSARIO.md).
 */

import { GENERATED_CHANGES, GENERATED_DATE } from "./changelog.generated";
import { APP_VERSION } from "../version";

/** Commit de referencia de la última entrega curada manualmente. */
export const LAST_RELEASE_COMMIT = "d8f447e";

export type ChangeCategory = "novedad" | "mejora" | "correccion" | "seguridad";

export interface ChangeItem {
  readonly category: ChangeCategory;
  readonly description: string;
  readonly tag?: string;
}

export interface Release {
  readonly version: string;
  readonly date: string; // Formato ISO YYYY-MM-DD
  readonly title: string;
  readonly summary: string;
  readonly highlights?: readonly string[];
  readonly changes: readonly ChangeItem[];
}

export const CHANGELOG_RELEASES: readonly Release[] = [
  {
    version: "1.4.0",
    date: "2026-12-18",
    title: "Entradas y Salidas, Preventivos, Proveedores/SAT y Escáner QR",
    summary:
      "Control centralizado de paquetería y material en tránsito, agenda preventiva con checklists, directorio de proveedores/SAT, préstamos activos y métricas MTTR.",
    highlights: [
      "Módulo Entradas y Salidas con paquetería, tránsito provisional, fotos y escáner IA",
      "Agenda de mantenimiento preventivo, alertas de garantía y préstamos de equipos",
      "Directorio de Proveedores y SAT externos con tiempos medios reales",
      "Escáner rápido QR / código de barras en cabecera y KPIs MTTR",
    ],
    changes: [
      {
        category: "novedad",
        description:
          "Nuevo módulo Entradas y Salidas (MOV-XXXX) conectado automáticamente con movimientos de equipos, repuestos, SAT externo y preavisos de compras.",
        tag: "Entradas y Salidas",
      },
      {
        category: "novedad",
        description:
          "Gestión de paquetería y entradas provisionales en tránsito con ubicación, fecha prevista, foto de etiqueta/albarán, escáner IA y notificaciones.",
        tag: "Paquetería",
      },
      {
        category: "novedad",
        description:
          "Módulo Preventivos y Préstamos con avisos diarios automáticos, checklists por modelo y devolución de préstamos en un clic.",
        tag: "Preventivos",
      },
      {
        category: "novedad",
        description:
          "Directorio de Proveedores y SAT externos con métricas de pedidos y tiempo medio real de reparación.",
        tag: "Proveedores",
      },
      {
        category: "mejora",
        description:
          "Escáner rápido QR / código de barras desde la cabecera y KPIs de MTTR, primera respuesta y reincidencia en Panel y gráficos.",
        tag: "Analítica",
      },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-11-30",
    title: "IA semántica con embeddings, indexación automática y vista dividida",
    summary:
      "Búsqueda híbrida con embeddings (Cloudflare Workers AI), indexación continua en segundo plano, vista dividida interactiva y mejoras de usabilidad.",
    highlights: [
      "Búsqueda semántica híbrida (1024 dims) compatible con Cloudflare Workers AI",
      "Indexación y vectorización automática en segundo plano para taller y correo",
      "Vista dividida (split-view) al abrir paneles de detalle en escritorio",
    ],
    changes: [
      {
        category: "novedad",
        description:
          "Soporte de embeddings de 1024 dimensiones (@cf/baai/bge-m3) y fusión híbrida FTS + vectorial en el asistente IA.",
        tag: "Asistente IA",
      },
      {
        category: "mejora",
        description:
          "Indexación automática incremental al crear o editar registros del taller, sincronizar correos y mediante cron periódico.",
        tag: "Asistente IA",
      },
      {
        category: "mejora",
        description:
          "Vista dividida en escritorio: al abrir un panel lateral derecho el contenido izquierdo se encoge suavemente sin quedar tapado.",
        tag: "Interfaz",
      },
      {
        category: "mejora",
        description:
          "Panel Trabajo en curso sin constancia enriquecido con equipo, serie, ubicación, descripción y prioridad; placeholders más tenues.",
        tag: "Analítica",
      },
      {
        category: "correccion",
        description:
          "Eliminada barra de desplazamiento horizontal espuria en la lista y visor del módulo de Correo.",
        tag: "Correo",
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-22",
    title: "Copias de seguridad portables, fusión selectiva y estabilidad",
    summary:
      "Importación y fusión selectiva de copias de seguridad (SPEC-0020), restauración atómica con rollback y mejoras de seguridad.",
    highlights: [
      "Fusión selectiva de copias de seguridad con vista previa de conflictos",
      "Restauración atómica con instantánea previa y recuperación automática",
      "Endurecimiento de seguridad y actualización de dependencias",
    ],
    changes: [
      {
        category: "novedad",
        description:
          "Fusión selectiva de copias de seguridad con cierre de dependencias, vista previa de conflictos y deshacer.",
        tag: "Copias",
      },
      {
        category: "mejora",
        description:
          "Descarga de copias mediante URLs firmadas y pre-subida desde cliente para superar el límite de 64 MB.",
        tag: "Copias",
      },
      {
        category: "seguridad",
        description:
          "Actualización de @convex-dev/auth y corrección de vulnerabilidades detectadas en auditoría npm.",
        tag: "Seguridad",
      },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-10-16",
    title: "Alta de equipos desde incidencias e inventario técnico avanzado",
    summary:
      "Mejora integral del flujo de mantenimiento que permite dar de alta equipos directamente al registrar incidencias, gestión de modelos de equipos normalizados y manuales técnicos.",
    highlights: [
      "Alta de nuevo equipo en caliente durante el registro de incidencias",
      "Modelos de equipos estandarizados con número de serie y fabricante",
      "Validación de intake público y privado con protección contra datos huérfanos",
    ],
    changes: [
      {
        category: "novedad",
        description:
          "Posibilidad de registrar un equipo nuevo directamente desde el formulario de reporte de incidencia cuando no está en inventario.",
        tag: "Equipos",
      },
      {
        category: "novedad",
        description:
          "Gestión de modelos de equipos en el backend y selector normalizado en la ficha de inventario.",
        tag: "Equipos",
      },
      {
        category: "mejora",
        description:
          "Autocompletado y validación en la recepción de incidencias públicas y asignación a técnicos.",
        tag: "Incidencias",
      },
      {
        category: "mejora",
        description:
          "Ampliación del visor de manuales y documentación técnica asociada a cada equipo.",
        tag: "Documentación",
      },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-10-15",
    title: "Lanzamiento oficial de Pulso Taller v1.0",
    summary:
      "Hito de producción con gestión completa de incidencias en tiempo real, catálogo de repuestos, generación de partes de trabajo en PDF, guardrails de arquitectura y seguridad.",
    highlights: [
      "Generación y exportación de partes de trabajo oficiales en PDF",
      "Guardrails de arquitectura limpia y tests de seguridad automáticos",
      "Editor de texto enriquecido para descripciones técnicas y seguimiento",
      "Nueva página de aterrizaje (Landing) y navegación optimizada para taller",
    ],
    changes: [
      {
        category: "novedad",
        description:
          "Exportador de partes de trabajo e informes técnicos en formato PDF con maquetación industrial.",
        tag: "Partes de trabajo",
      },
      {
        category: "novedad",
        description:
          "Editor enriquecido para seguimiento de incidencias, permitiendo notas estructuradas e imágenes de apoyo.",
        tag: "Incidencias",
      },
      {
        category: "seguridad",
        description:
          "Suite de tests de seguridad (AppSec) y guardrails estrictos en AGENTS.md para proteger mutaciones e inmutabilidad de auditoría.",
        tag: "Seguridad",
      },
      {
        category: "mejora",
        description:
          "Implementación del hook responsive useRowsThatFit y componente ListArea para listas fluidas sin salto de diseño.",
        tag: "UI / UX",
      },
      {
        category: "mejora",
        description:
          "Nueva página pública de presentación con resumen de capacidades y acceso profesional para técnicos.",
        tag: "Landing",
      },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-10-14",
    title: "Despliegue automatizado y respaldo en Synology NAS",
    summary:
      "Herramientas de despliegue productivo on-premise en Synology NAS, scripts de diagnóstico, índice de módulos y copias de seguridad automáticas.",
    highlights: [
      "Scripts de instalación desatendida y doctor en Synology NAS",
      "Comprobación de integridad del índice de módulos Convex",
      "Sistema de copias de seguridad de datos y volúmenes de Docker",
    ],
    changes: [
      {
        category: "novedad",
        description:
          "Suite de automatización nasSetup y nasBackup para orquestación en servidor Synology del taller.",
        tag: "Infraestructura",
      },
      {
        category: "mejora",
        description:
          "Solicitud unificada de credenciales en scripts administrativos para evitar redundancia de autenticación.",
        tag: "Scripts",
      },
      {
        category: "mejora",
        description:
          "Dashboard de resumen con métricas clave de estado del taller y disponibilidad de equipos.",
        tag: "Dashboard",
      },
      {
        category: "correccion",
        description:
          "Alineación del índice de módulos de Convex previo al empaquetado para evitar fallos de despliegue.",
        tag: "Convex",
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-10-13",
    title: "Informes semanales y refactorización de máquinas de estado",
    summary:
      "Aislamiento de la lógica de negocio en máquinas de estados puras para incidencias y peticiones de repuesto, con soporte de informes semanales.",
    highlights: [
      "Aislamiento estricto de máquinas de estados en src/lib/",
      "Generación de informes semanales consolidados de mantenimiento",
    ],
    changes: [
      {
        category: "novedad",
        description:
          "Módulo de informes semanales para agregación periódica de actividad de mantenimiento y consumos.",
        tag: "Informes",
      },
      {
        category: "mejora",
        description:
          "Refactorización de la máquina de estados de incidencias (incidentFlow.ts) y peticiones de repuesto (requestFlow.ts).",
        tag: "Arquitectura",
      },
      {
        category: "correccion",
        description:
          "Control de transiciones inválidas y consistencia en el ciclo de vida de peticiones de repuesto.",
        tag: "Peticiones",
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-10-11",
    title: "Cimientos del sistema Pulso Taller",
    summary:
      "Estructura inicial del proyecto con Convex, React 19, Tailwind CSS v4, autenticación, control de permisos RBAC y gestión de compras.",
    highlights: [
      "Configuración inicial de entorno local con Docker y Convex",
      "Control de repuestos y órdenes de compra con trazabilidad",
      "Centro de notificaciones interactivo para técnicos y administradores",
    ],
    changes: [
      {
        category: "novedad",
        description:
          "Estructura base del frontend con Vite 7, Tailwind CSS v4 y componentes accesibles Radix UI.",
        tag: "Base",
      },
      {
        category: "novedad",
        description:
          "Catálogo de repuestos con control de existencias, compatibilidad con equipos y alertas de stock bajo.",
        tag: "Repuestos",
      },
      {
        category: "novedad",
        description:
          "Módulo de compras con gestión de órdenes y peticiones de repuesto vinculadas a incidencias.",
        tag: "Compras",
      },
      {
        category: "seguridad",
        description:
          "Autenticación con Convex Auth, roles de usuario (admin, técnico) y auditoría de seguridad.",
        tag: "Seguridad",
      },
    ],
  },
];

/**
 * Devuelve todas las versiones registradas ordenadas de más reciente a más antigua,
 * anteponiendo automáticamente los cambios de compilaciones posteriores a la
 * última entrega curada si existen.
 */
export function getAllReleases(): readonly Release[] {
  if (GENERATED_CHANGES.length === 0) {
    return CHANGELOG_RELEASES;
  }
  const latestManual = CHANGELOG_RELEASES[0];
  const autoVersion =
    APP_VERSION !== latestManual.version
      ? APP_VERSION
      : latestManual.version.replace(/(\d+)$/, (n) => String(Number(n) + 1));
  const autoDate =
    GENERATED_DATE >= latestManual.date ? GENERATED_DATE : latestManual.date;

  const autoRelease: Release = {
    version: autoVersion,
    date: autoDate,
    title: "Actualizaciones recientes de compilación",
    summary: `Cambios incorporados automáticamente desde el commit ${LAST_RELEASE_COMMIT}.`,
    changes: GENERATED_CHANGES,
  };
  return [autoRelease, ...CHANGELOG_RELEASES];
}

/**
 * Devuelve la versión más reciente registrada en la bitácora.
 */
export function getLatestRelease(): Release {
  return getAllReleases()[0];
}

/**
 * Busca una entrega por su identificador de versión (ej: "1.0.0" o "v1.0.0").
 */
export function getReleaseByVersion(version: string): Release | undefined {
  const clean = version.trim().replace(/^v/i, "");
  return getAllReleases().find((r) => r.version === clean);
}

/**
 * Formatea una fecha ISO (YYYY-MM-DD) al estándar en español (ej. "16 de octubre de 2026").
 */
export function formatReleaseDate(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr;
  }
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

const CHANGE_CATEGORY_LABELS: Record<ChangeCategory, string> = {
  novedad: "Novedad",
  mejora: "Mejora",
  correccion: "Corrección",
  seguridad: "Seguridad",
};

/**
 * Etiqueta legible para la categoría del cambio.
 */
export function getCategoryLabel(category: ChangeCategory): string {
  return CHANGE_CATEGORY_LABELS[category];
}
