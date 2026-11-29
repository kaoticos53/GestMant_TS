import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import { actorDisplayName } from "../_auth/actor";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { readAuditAlertRoles } from "../auditAlerts";
import { hasCapability } from "../permissions";
import {
  DEFAULT_ROLE,
  effectiveUserRoles,
  userMatchesAnyRole,
} from "../../lib/roles";
import { richDocToPlainText } from "../../lib/richDoc";
import { formatDate } from "../../lib/workshop";
import { INCIDENT_STATUSES, ROLES } from "../schema";

export type Actor = Doc<"users">;
export type LifecycleNote = NonNullable<
  Doc<"incidents">["lifecycleNotes"]
>[number];

/** Coordinador del taller: responsable de repuestos o administrador. */
export function isModerator(user: Actor | null): boolean {
  return userMatchesAnyRole(user, [ROLES.ADMIN, ROLES.MANAGER]);
}

export function actorName(user: Actor): string {
  return actorDisplayName(user);
}

/** ¿La incidencia está en manos de este actor (técnico u orden de taller)? */
export function isAssignedTo(
  actor: Actor,
  incident: Doc<"incidents">,
): boolean {
  return (
    incident.assigneeId === actor._id ||
    incident.workshopAssigneeId === actor._id
  );
}

/** Usuario autenticado o error. */
export async function requireActor(
  ctx: QueryCtx | MutationCtx,
): Promise<Actor> {
  const userId = await getAuthUserId(ctx);
  const user = userId === null ? null : await ctx.db.get(userId);
  if (!user || user.active === false || user.isAnonymous === true) {
    throw new ConvexError(
      user?.active === false
        ? "Esta cuenta ha sido dada de baja o no está activa."
        : "Debes iniciar sesión con una cuenta registrada para gestionar incidencias.",
    );
  }
  return user;
}

export async function getIncident(
  ctx: QueryCtx | MutationCtx,
  id: Id<"incidents">,
) {
  const incident = await ctx.db.get(id);
  if (!incident) throw new ConvexError("La incidencia ya no existe.");
  return incident;
}

/**
 * La puerta de las acciones de una incidencia que no son «tener el rol» sino
 * «llevarla»: verificar, cerrar, enviar a reparación externa, corregir el equipo.
 * Devuelve el aviso de por qué no se puede —o `null` si se puede—, para que
 * `secureMutation` lo apunte y lo enseñe sin confundirlo con un error del flujo.
 *
 * `scope` distingue los dos papeles que tiene una incidencia abierta: el técnico
 * en el sitio (`assigneeId`) y el técnico de la orden de taller
 * (`workshopAssigneeId`). Quien reasigna la orden solo puede ser quien la lleva
 * en taller; quien cierra el trabajo, cualquiera de los dos. `order` es esa
 * orden de taller; `any` es el caso entero (el técnico del sitio o el de taller).
 */
export type IncidentWorkerScope = "any" | "order";

export function incidentWorkerPolicy<T extends { incidentId: Id<"incidents"> }>(
  message: string,
  scope: IncidentWorkerScope = "any",
) {
  return async (
    ctx: MutationCtx,
    actor: Actor,
    args: T,
  ): Promise<string | null> => {
    const incident = await ctx.db.get(args.incidentId);
    // Si no existe, el handler lo dirá con su propio mensaje: aquí no hay
    // decisión de permisos que apuntar.
    if (!incident) return null;
    if (await hasCapability(ctx, actor, "manageIncidents")) return null;
    const allowed =
      scope === "order"
        ? incident.workshopAssigneeId === actor._id
        : isAssignedTo(actor, incident);
    return allowed ? null : message;
  };
}

/**
 * Quién recibe los avisos del expediente: los usuarios activos cuyo rol está en
 * la audiencia configurada en «Ajustes del taller».
 */
export async function auditAlertRecipientIds(
  ctx: MutationCtx,
): Promise<Id<"users">[]> {
  const roles = new Set(await readAuditAlertRoles(ctx));
  if (roles.size === 0) return [];
  const users = await ctx.db.query("users").collect();
  return users
    .filter((user) => {
      if (user.active === false || user.isAnonymous === true) return false;
      const assigned = effectiveUserRoles(user);
      const resolved = assigned.length > 0 ? assigned : [DEFAULT_ROLE];
      return resolved.some((roleKey) => roles.has(roleKey));
    })
    .map((user) => user._id);
}

/** Traza que cada paso deja en la ficha de la incidencia. */
export function historyEntry(
  status: (typeof INCIDENT_STATUSES)[keyof typeof INCIDENT_STATUSES],
  at: number,
  by?: string,
  note?: string,
) {
  return {
    status,
    at,
    ...(by ? { by } : {}),
    ...(note ? { note } : {}),
  };
}

/**
 * Control de Concurrencia Optimista (Optimistic Locking).
 * Si el cliente envía `expectedUpdatedAt` y la incidencia en base de datos
 * tiene un `updatedAt` posterior, se rechaza la mutación para evitar sobreescritura
 * accidental entre técnicos concurrentes.
 */
export function assertIncidentNotModified(
  incident: Doc<"incidents">,
  expectedUpdatedAt?: number,
): void {
  if (expectedUpdatedAt === undefined) return;
  if (incident.updatedAt > expectedUpdatedAt) {
    throw new ConvexError(
      "CONFLICT: La incidencia ha sido modificada por otro usuario mientras la editabas. Por favor, revisa los cambios antes de continuar.",
    );
  }
}

/** Crea la ficha de mantenimiento histórica al cerrar una incidencia sobre un equipo. */
export async function createHistorySheet(
  ctx: MutationCtx,
  args: {
    incident: Doc<"incidents">;
    equipmentId: Id<"equipment">;
    status: (typeof INCIDENT_STATUSES)["RESOLVED" | "UNRESOLVED"];
    notes?: string;
    technician: string;
    closedAt: number;
  },
): Promise<Id<"maintenanceRecords">> {
  const { incident } = args;
  const linkedRequest = await ctx.db
    .query("partRequests")
    .withIndex("by_incident", (q) => q.eq("incidentId", incident._id))
    .filter((q) => q.eq(q.field("deletedAt"), undefined))
    .first();

  const reported = formatDate(incident.reportedAt);
  const closed = formatDate(args.closedAt);
  const lines = [
    `Incidencia ${incident.reference}: notificada por ${incident.reporterName}${incident.reporterRole ? ` (${incident.reporterRole})` : ""} el ${reported}${incident.location ? ` en ${incident.location}` : ""}.`,
    `Equipo: ${incident.equipmentKind} ${incident.model}${incident.serialNumber ? ` · S/N ${incident.serialNumber}` : ""}.`,
    `Avería descrita: ${richDocToPlainText(incident.description)}`,
    args.notes ? `Notas del técnico: ${args.notes}` : "",
    incident.externalRepair
      ? `Reparación externa: ${incident.externalRepair.companyName}${incident.externalRepair.repairNotes ? ` · ${incident.externalRepair.repairNotes}` : ""}${incident.externalRepair.cost !== undefined ? ` · Coste: ${incident.externalRepair.cost} €` : ""}.`
      : "",
    `Cierre: ${args.status === INCIDENT_STATUSES.RESOLVED ? "resuelta" : "sin resolución"} por ${args.technician} el ${closed}.`,
    linkedRequest ? `Material: petición ${linkedRequest.reference}.` : "",
  ].filter(Boolean);

  return await ctx.db.insert("maintenanceRecords", {
    equipmentId: args.equipmentId,
    kind: "repair",
    title: `Incidencia ${incident.reference}`,
    description: lines.join("\n"),
    performedAt: args.closedAt,
    technician: args.technician,
    ...(linkedRequest ? { requestId: linkedRequest._id } : {}),
    createdAt: args.closedAt,
    updatedAt: args.closedAt,
  });
}
