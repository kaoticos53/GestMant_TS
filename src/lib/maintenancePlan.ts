import { DAY_MS } from "./constants";

export type PreventiveStatus =
  | "overdue"
  | "due_soon"
  | "upcoming"
  | "ok"
  | "unscheduled";

export type WarrantyStatus =
  | "expired"
  | "expiring_soon"
  | "active"
  | "none";

export const PREVENTIVE_STATUS_META: Record<
  PreventiveStatus,
  { label: string; toneClass: string; rank: number }
> = {
  overdue: {
    label: "Vencido",
    toneClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-300",
    rank: 0,
  },
  due_soon: {
    label: "Próx. 7 días",
    toneClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300",
    rank: 1,
  },
  upcoming: {
    label: "Próx. 30 días",
    toneClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-300",
    rank: 2,
  },
  ok: {
    label: "Al día",
    toneClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300",
    rank: 3,
  },
  unscheduled: {
    label: "Sin intervalo",
    toneClass: "border-border bg-muted/40 text-muted-foreground",
    rank: 4,
  },
};

export const WARRANTY_STATUS_META: Record<
  WarrantyStatus,
  { label: string; toneClass: string }
> = {
  expired: {
    label: "Garantía vencida",
    toneClass: "border-border bg-muted/50 text-muted-foreground",
  },
  expiring_soon: {
    label: "Garantía por vencer",
    toneClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300",
  },
  active: {
    label: "En garantía",
    toneClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300",
  },
  none: {
    label: "Sin garantía",
    toneClass: "border-border bg-muted/40 text-muted-foreground",
  },
};

/** Calcula el próximo vencimiento de mantenimiento preventivo de un equipo. */
export function computePreventiveSchedule(args: {
  intervalDays?: number;
  lastPerformedAt?: number;
  createdAt: number;
  now?: number;
}): {
  status: PreventiveStatus;
  dueAt: number | null;
  daysRemaining: number | null;
} {
  const interval = args.intervalDays;
  if (interval === undefined || !Number.isFinite(interval) || interval <= 0) {
    return { status: "unscheduled", dueAt: null, daysRemaining: null };
  }
  const now = args.now ?? Date.now();
  const anchor = args.lastPerformedAt ?? args.createdAt;
  const dueAt = anchor + Math.round(interval) * DAY_MS;
  const daysRemaining = Math.ceil((dueAt - now) / DAY_MS);

  if (daysRemaining < 0) {
    return { status: "overdue", dueAt, daysRemaining };
  }
  if (daysRemaining <= 7) {
    return { status: "due_soon", dueAt, daysRemaining };
  }
  if (daysRemaining <= 30) {
    return { status: "upcoming", dueAt, daysRemaining };
  }
  return { status: "ok", dueAt, daysRemaining };
}

/** Evalúa el estado de la garantía de un equipo. */
export function computeWarrantyStatus(args: {
  warrantyEndDate?: number;
  now?: number;
}): {
  status: WarrantyStatus;
  daysRemaining: number | null;
} {
  if (args.warrantyEndDate === undefined) {
    return { status: "none", daysRemaining: null };
  }
  const now = args.now ?? Date.now();
  const daysRemaining = Math.ceil((args.warrantyEndDate - now) / DAY_MS);
  if (daysRemaining < 0) {
    return { status: "expired", daysRemaining };
  }
  if (daysRemaining <= 30) {
    return { status: "expiring_soon", daysRemaining };
  }
  return { status: "active", daysRemaining };
}
