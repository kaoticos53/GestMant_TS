import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { buildToolResultTable } from "../../lib/ai/tables";
import type { AiResultTable } from "../../lib/ai/types";

export interface WorkshopToolActor {
  userId: Id<"users">;
  allowedModules: string[];
  canViewMailbox: boolean;
  canParts: boolean;
  canEquipment: boolean;
  canIncidents: boolean;
  requestsOwnOnly: boolean;
}

export interface WorkshopToolInvocation {
  ctx: ActionCtx;
  actor: WorkshopToolActor;
  strArg: (key: string) => string | undefined;
  recordTable: <T>(data: T) => string;
}

export type WorkshopToolHandler = (
  invocation: WorkshopToolInvocation,
) => Promise<string>;

const WORKSHOP_TOOL_HANDLERS: Record<string, WorkshopToolHandler> = {
  get_workshop_stats: async ({ ctx }) =>
    JSON.stringify(
      await ctx.runQuery(internal._ai.workshopTools.queryStats, {}),
    ),
  search_equipment: async ({ ctx, strArg, recordTable }) =>
    recordTable(
      await ctx.runQuery(internal._ai.workshopTools.queryEquipment, {
        query: strArg("query"),
      }),
    ),
  get_equipment_history: async ({ ctx, actor, strArg }) =>
    JSON.stringify(
      await ctx.runQuery(internal._ai.workshopTools.queryEquipmentHistory, {
        codeOrModel: strArg("codeOrModel") ?? "",
        canIncidents: actor.canIncidents,
        canParts: actor.canParts,
      }),
    ),
  search_incidents: async ({ ctx, actor, strArg, recordTable }) =>
    recordTable(
      await ctx.runQuery(internal._ai.workshopTools.queryIncidents, {
        query: strArg("query"),
        onlyOpen: strArg("onlyOpen") === "true",
        assigneeId: strArg("mineOnly") === "true" ? actor.userId : undefined,
      }),
    ),
  search_spare_parts: async ({ ctx, strArg, recordTable }) =>
    recordTable(
      await ctx.runQuery(internal._ai.workshopTools.querySpareParts, {
        query: strArg("query"),
        lowStockOnly: strArg("lowStockOnly") === "true",
      }),
    ),
  search_part_requests: async ({ ctx, actor, strArg, recordTable }) =>
    recordTable(
      await ctx.runQuery(internal._ai.workshopTools.queryPartRequests, {
        query: strArg("query"),
        requesterId:
          actor.requestsOwnOnly || strArg("mineOnly") === "true"
            ? actor.userId
            : undefined,
      }),
    ),
  search_purchase_orders: async ({ ctx, strArg, recordTable }) =>
    recordTable(
      await ctx.runQuery(internal._ai.workshopTools.queryPurchasing, {
        query: strArg("query"),
      }),
    ),
  search_manuals: async ({ ctx, strArg, recordTable }) =>
    recordTable(
      await ctx.runQuery(internal._ai.workshopTools.queryManuals, {
        query: strArg("query"),
      }),
    ),
  search_workshop_memory: async ({ ctx, actor, strArg }) =>
    JSON.stringify(
      await ctx.runAction(internal.aiMemory.searchMemoryHybrid, {
        userId: actor.userId,
        query: strArg("query") ?? "",
        allowedModules: actor.allowedModules,
        includeMailbox: actor.canViewMailbox,
      }),
    ),
  search_mailbox: async ({ ctx, actor, strArg }) => {
    if (!actor.canViewMailbox) {
      return JSON.stringify({ error: "Sin permiso para consultar tu buzón." });
    }
    return JSON.stringify(
      await ctx.runQuery(internal._ai.workshopTools.queryMailbox, {
        userId: actor.userId,
        query: strArg("query"),
        tag: strArg("tag"),
      }),
    );
  },
  search_movements: async ({ ctx, actor, strArg }) =>
    JSON.stringify(
      await ctx.runQuery(internal._ai.workshopTools.queryMovements, {
        query: strArg("query"),
        canParts: actor.canParts,
        canEquipment: actor.canEquipment,
      }),
    ),
};

/**
 * Despacha una herramienta del chat asistente del taller usando un registro
 * extensible por nombre (OCP).
 */
export async function executeWorkshopTool(
  ctx: ActionCtx,
  name: string,
  rawArgs: string,
  allowedNames: ReadonlySet<string>,
  actor: WorkshopToolActor,
  collectedTables?: AiResultTable[],
): Promise<string> {
  if (!allowedNames.has(name)) {
    return JSON.stringify({
      error: "Herramienta no permitida para tu rol o módulo desactivado.",
    });
  }

  let parsedArgs: Record<string, unknown> = {};
  try {
    const raw: unknown = JSON.parse(rawArgs || "{}");
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      parsedArgs = raw as Record<string, unknown>;
    }
  } catch {
    parsedArgs = {};
  }

  const strArg = (key: string): string | undefined =>
    typeof parsedArgs[key] === "string" ? parsedArgs[key] : undefined;

  const recordTable = <T>(data: T): string => {
    if (collectedTables) {
      const table = buildToolResultTable(name, data);
      if (table) {
        const idx = collectedTables.findIndex((t) => t.kind === table.kind);
        if (idx >= 0) collectedTables[idx] = table;
        else collectedTables.push(table);
      }
    }
    return JSON.stringify(data);
  };

  const handler = WORKSHOP_TOOL_HANDLERS[name];
  if (!handler) {
    return JSON.stringify({ error: `Herramienta desconocida: ${name}` });
  }
  return await handler({ ctx, actor, strArg, recordTable });
}
