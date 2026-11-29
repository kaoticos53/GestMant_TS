import { isRequestAwaitingDelivery, lineRemaining } from "../../lib/requestFlow";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { INCIDENT_PRIORITIES } from "../schema";

export type PendingPart = {
  name: string;
  quantity: number;
  since: number;
};

/**
 * Repuestos que todavía faltan por llegar para una incidencia, ordenados por
 * antigüedad de petición.
 */
export async function pendingPartsOf(
  ctx: QueryCtx | MutationCtx,
  incidentId: Id<"incidents">,
): Promise<PendingPart[]> {
  const requests = await ctx.db
    .query("partRequests")
    .withIndex("by_incident", (q) => q.eq("incidentId", incidentId))
    .collect();
  return requests
    .filter(
      (request) =>
        request.deletedAt === undefined &&
        isRequestAwaitingDelivery(request.status),
    )
    .sort((a, b) => a.createdAt - b.createdAt)
    .flatMap((request) =>
      request.lines
        .map((line) => ({
          name: line.name,
          quantity: lineRemaining(line, request.status),
          since: request.createdAt,
        }))
        .filter((part) => part.quantity > 0),
    );
}

/**
 * Recorte público de seguimiento de una incidencia: omite notas internas,
 * documentos y actores internos.
 */
export async function trackingOf(
  ctx: QueryCtx | MutationCtx,
  incident: Doc<"incidents">,
) {
  return {
    code: incident.publicCode ?? null,
    status: incident.status,
    priority: incident.priority ?? INCIDENT_PRIORITIES.MEDIUM,
    priorityNote: incident.priorityNote ?? null,
    priorityChangedAt: incident.priorityChangedAt ?? null,
    userNote: incident.userNote ?? null,
    equipmentKind: incident.equipmentKind ?? null,
    model: incident.model ?? null,
    serialNumber: incident.serialNumber ?? null,
    location: incident.location ?? null,
    description: incident.description,
    reportedAt: incident.reportedAt,
    closedAt: incident.closedAt ?? null,
    assigneeName: incident.assigneeName ?? null,
    workshopAssigneeName: incident.workshopAssigneeName ?? null,
    history: incident.history.map((entry) => ({
      status: entry.status,
      at: entry.at,
    })),
    pendingParts: await pendingPartsOf(ctx, incident._id),
  };
}
