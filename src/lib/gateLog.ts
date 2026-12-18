import { DAY_MS } from "./constants";
import { toCsv } from "./export";

/** Dirección física del movimiento respecto al taller. */
export const GATE_DIRECTIONS = ["in", "out", "internal"] as const;
export type GateDirection = (typeof GATE_DIRECTIONS)[number];

/** Categoría del elemento registrado en el libro de entradas y salidas. */
export const GATE_CATEGORIES = [
  "parcel",
  "material",
  "equipment",
  "part",
  "other",
] as const;
export type GateCategory = (typeof GATE_CATEGORIES)[number];

/** Estados del ciclo de vida de un registro de entrada/salida. */
export const GATE_STATUSES = [
  "expected",
  "received",
  "pending_dispatch",
  "delivered",
  "dispatched",
  "returned",
  "recorded",
] as const;
export type GateStatus = (typeof GATE_STATUSES)[number];

export const GATE_DIRECTION_META: Record<
  GateDirection,
  { label: string; shortLabel: string; toneClass: string }
> = {
  in: {
    label: "Entrada",
    shortLabel: "Entrada",
    toneClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300",
  },
  out: {
    label: "Salida",
    shortLabel: "Salida",
    toneClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300",
  },
  internal: {
    label: "Traslado interno",
    shortLabel: "Traslado",
    toneClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-300",
  },
};

export const GATE_CATEGORY_META: Record<
  GateCategory,
  { label: string; shortLabel: string }
> = {
  parcel: { label: "Paquetería", shortLabel: "Paquete" },
  material: {
    label: "Material / Tránsito",
    shortLabel: "Material",
  },
  equipment: { label: "Equipos y SAT", shortLabel: "Equipo" },
  part: { label: "Repuestos", shortLabel: "Repuesto" },
  other: { label: "Otros", shortLabel: "Otro" },
};

export const GATE_STATUS_META: Record<
  GateStatus,
  { label: string; toneClass: string }
> = {
  expected: {
    label: "Esperado",
    toneClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-300",
  },
  received: {
    label: "Recibido en taller",
    toneClass:
      "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/30 dark:text-indigo-300",
  },
  pending_dispatch: {
    label: "En tránsito (pend. envío)",
    toneClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300",
  },
  delivered: {
    label: "Entregado",
    toneClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300",
  },
  dispatched: {
    label: "Expedido / Enviado",
    toneClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300",
  },
  returned: {
    label: "Devuelto",
    toneClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-300",
  },
  recorded: {
    label: "Registrado",
    toneClass:
      "border-border bg-muted/50 text-muted-foreground",
  },
};

const GATE_TRANSITIONS: Record<GateStatus, readonly GateStatus[]> = {
  expected: ["received", "pending_dispatch", "delivered", "returned"],
  received: ["delivered", "pending_dispatch", "dispatched", "returned"],
  pending_dispatch: ["dispatched", "delivered", "returned"],
  delivered: [],
  dispatched: [],
  returned: [],
  recorded: [],
};

/** Comprueba si una transición de estado en el libro de entradas y salidas es válida. */
export function canTransitionGateLog(
  from: GateStatus,
  to: GateStatus,
): boolean {
  return GATE_TRANSITIONS[from].includes(to);
}

/** Devuelve los estados destino permitidos desde el estado actual. */
export function allowedGateLogTransitions(
  status: GateStatus,
): readonly GateStatus[] {
  return GATE_TRANSITIONS[status];
}

/** Estado inicial por defecto al crear un registro manual en el libro. */
export function initialGateLogStatus(args: {
  direction: GateDirection;
  category: GateCategory;
  provisional?: boolean;
  expected?: boolean;
}): GateStatus {
  if (args.expected) return "expected";
  if (args.provisional && args.direction === "in") return "pending_dispatch";
  if (args.direction === "out") return "dispatched";
  if (args.direction === "internal") return "recorded";
  if (args.category === "parcel" || args.category === "material") {
    return "received";
  }
  return "recorded";
}

/** Indica si un registro esperado o en tránsito provisional ha superado su fecha prevista. */
export function isGateLogOverdue(
  entry: { status: GateStatus; expectedAt?: number },
  now: number = Date.now(),
): boolean {
  if (entry.expectedAt === undefined) return false;
  if (entry.status !== "expected" && entry.status !== "pending_dispatch") {
    return false;
  }
  return entry.expectedAt < now;
}

/** Días completos transcurridos desde la creación del registro (útil para material en tránsito). */
export function gateLogDaysElapsed(
  createdAt: number,
  now: number = Date.now(),
): number {
  return Math.max(0, Math.floor((now - createdAt) / DAY_MS));
}

export interface GateLogCsvEntry {
  reference: string;
  createdAt: number;
  direction: GateDirection;
  category: GateCategory;
  status: GateStatus;
  title: string;
  quantity?: number;
  unit?: string;
  carrier?: string;
  trackingNumber?: string;
  origin?: string;
  destination?: string;
  storageLocation?: string;
  recipientName?: string;
  actorName: string;
  notes?: string;
}

/** Genera el contenido CSV del libro de entradas y salidas usando separador `;`. */
export function buildGateLogCsv(entries: readonly GateLogCsvEntry[]): string {
  const header = [
    "Referencia",
    "Fecha",
    "Dirección",
    "Categoría",
    "Estado",
    "Descripción",
    "Cantidad",
    "Transportista",
    "Tracking",
    "Origen",
    "Destino",
    "Ubicación provisional",
    "Destinatario",
    "Registrado por",
    "Notas",
  ];
  const rows = entries.map((item) => [
    item.reference,
    new Date(item.createdAt).toLocaleString("es-ES"),
    GATE_DIRECTION_META[item.direction].label,
    GATE_CATEGORY_META[item.category].label,
    GATE_STATUS_META[item.status].label,
    item.title,
    item.quantity !== undefined
      ? `${item.quantity}${item.unit ? ` ${item.unit}` : ""}`
      : "",
    item.carrier ?? "",
    item.trackingNumber ?? "",
    item.origin ?? "",
    item.destination ?? "",
    item.storageLocation ?? "",
    item.recipientName ?? "",
    item.actorName,
    item.notes ?? "",
  ]);
  return toCsv(header, rows);
}
