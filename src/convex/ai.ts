import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import {
  AI_MAX_CALLS_PER_USER_HOUR,
  AI_MAX_IMAGE_DATA_URL_BYTES,
  AI_MAX_QUESTION_LENGTH,
  AI_WINDOW_MS,
  admitAiUsage,
  aiCapabilitiesFromGrants,
  buildEquipmentLabelMessages,
  buildIncidentQaMessages,
  buildWorkshopChatMessages,
  isAiRoleAllowed,
  matchCatalogEquipmentModel,
  parseEquipmentLabelResponse,
  parseIncidentQaResponse,
  parseWorkshopQaResponse,
  resolveAllowedAiTools,
  type EquipmentLabelExtraction,
  type IncidentContextItem,
  type IncidentQaAnswer,
  type WorkshopContextSnapshot,
  type WorkshopQaAnswer,
} from "../lib/ai";
import { compactChatTurns } from "../lib/ai/memory";
import { buildToolResultTable } from "../lib/ai/tables";
import type { AiResultTable } from "../lib/ai/types";
import { isClosedIncident } from "../lib/incidentFlow";
import { PURCHASE_ORDER_STATUS_META } from "../lib/purchasing";
import { DEFAULT_ROLE, effectiveUserRoles, isAdminUser } from "../lib/roles";
import { richDocToPlainText } from "../lib/richDoc";
import { truncateWithEllipsis } from "../lib/text";
import { INCIDENT_STATUS_META, STATUS_META } from "../lib/workshop";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  callDeepSeekJsonWithUsage,
  callDeepSeekWithTools,
} from "./_ai/client";
import { decryptSecret } from "./_auth/secretCrypto";
import { secureMutation } from "./_auth/secureMutation";
import { grantsForRoles } from "./permissions";
import { freeReference } from "./references";
import { PURCHASE_ORDER_STATUSES, PURCHASE_REQUEST_STATUSES } from "./schema";

const PURGE_LIMIT = 100;
const MAX_INCIDENT_CONTEXT = 60;

async function activeMemberDoc(ctx: QueryCtx): Promise<Doc<"users"> | null> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return null;
  const user = await ctx.db.get(userId);
  if (user === null || user.active === false || user.isAnonymous === true) {
    return null;
  }
  return user;
}

/** Indica al cliente si el usuario autenticado tiene acceso a las funciones de IA. */
export const availability = query({
  args: {},
  handler: async (ctx) => {
    const emptyCapabilities = {
      equipment: false,
      incidents: false,
      requests: false,
      purchasing: false,
      parts: false,
      manuals: false,
    };
    const member = await activeMemberDoc(ctx);
    if (member === null) {
      return {
        available: false,
        tasks: {
          labelScanner: false,
          incidentQa: false,
          workshopChat: false,
          mailTriage: false,
        },
        capabilities: emptyCapabilities,
        requestsOwnOnly: false,
        canViewMailbox: false,
        canCreateRequests: false,
        canManagePurchasing: false,
        aiMailboxExcluded: false,
        userName: "",
      };
    }

    const row = await ctx.db
      .query("aiSettings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();
    const enabled = row?.enabled ?? false;
    const storedRaw = (row?.apiKey ?? "").trim();
    let hasUsableStored = false;
    if (storedRaw !== "") {
      try {
        hasUsableStored = (await decryptSecret(storedRaw)).trim() !== "";
      } catch {
        hasUsableStored = false;
      }
    }
    const hasEnv = (process.env.DEEPSEEK_API_KEY ?? "").trim() !== "";
    const assignedRoles = effectiveUserRoles(member);
    const roles = assignedRoles.length > 0 ? assignedRoles : [DEFAULT_ROLE];
    const roleAllowed = isAiRoleAllowed(roles, row?.allowedRoles ?? []);
    const baseAvailable = enabled && (hasUsableStored || hasEnv) && roleAllowed;
    const grants = await grantsForRoles(ctx, roles);

    const tasks = {
      labelScanner: baseAvailable && (row?.tasks?.labelScanner ?? true),
      incidentQa: baseAvailable && (row?.tasks?.incidentQa ?? true),
      workshopChat: baseAvailable && (row?.tasks?.workshopChat ?? true),
      mailTriage: baseAvailable && (row?.tasks?.mailTriage ?? true),
    };

    return {
      available: baseAvailable,
      tasks,
      capabilities: aiCapabilitiesFromGrants(grants),
      requestsOwnOnly:
        !grants.viewRequests &&
        !grants.decideRequests &&
        Boolean(grants.createRequests),
      canViewMailbox: Boolean(grants.viewMailbox),
      canCreateRequests: Boolean(grants.createRequests),
      canManagePurchasing: Boolean(grants.managePurchasing),
      aiMailboxExcluded: Boolean(member.aiMailboxExcluded),
      userName: member.name?.trim() || member.email?.trim() || "Técnico",
    };
  },
});

export const assertActiveMember = internalQuery({
  args: {},
  handler: async (ctx): Promise<Id<"users">> => {
    const member = await activeMemberDoc(ctx);
    if (member === null) {
      throw new ConvexError(
        "Solo los miembros registrados y activos del taller pueden usar el asistente IA.",
      );
    }
    return member._id;
  },
});

export const activeMemberProfile = internalQuery({
  args: {},
  handler: async (ctx) => {
    const member = await activeMemberDoc(ctx);
    if (member === null) {
      throw new ConvexError(
        "Solo los miembros registrados y activos del taller pueden usar el asistente IA.",
      );
    }
    const assigned = effectiveUserRoles(member);
    const roles = assigned.length > 0 ? assigned : [DEFAULT_ROLE];
    const role = roles[0];
    const grants = await grantsForRoles(ctx, roles);
    return {
      userId: member._id,
      name: member.name?.trim() || member.email?.trim() || "Técnico",
      role,
      roles,
      isAdmin: isAdminUser(member),
      capabilities: aiCapabilitiesFromGrants(grants),
      requestsOwnOnly:
        !grants.viewRequests &&
        !grants.decideRequests &&
        Boolean(grants.createRequests),
      canViewMailbox: Boolean(grants.viewMailbox),
      canCreateRequests: Boolean(grants.createRequests),
      canManagePurchasing: Boolean(grants.managePurchasing),
      aiMailboxExcluded: Boolean(member.aiMailboxExcluded),
      userName: member.name?.trim() || member.email?.trim() || "Técnico",
    };
  },
});

export const openRecordContext = internalQuery({
  args: {
    kind: v.union(
      v.literal("incident"),
      v.literal("request"),
      v.literal("purchaseOrder"),
    ),
    id: v.string(),
    userId: v.id("users"),
    canIncidents: v.boolean(),
    canRequests: v.boolean(),
    requestsOwnOnly: v.boolean(),
    canPurchasing: v.boolean(),
  },
  handler: async (ctx, args): Promise<string | null> => {
    if (args.kind === "incident") {
      if (!args.canIncidents) return null;
      const docId = ctx.db.normalizeId("incidents", args.id);
      if (!docId) return null;
      const inc = await ctx.db.get(docId);
      if (!inc || inc.deletedAt !== undefined) return null;
      const statusLabel = INCIDENT_STATUS_META[inc.status]?.label ?? inc.status;
      return `Incidencia ${inc.reference} | Estado: ${statusLabel}${inc.model ? ` | Equipo/Modelo: ${inc.model}` : ""}${inc.assigneeName ? ` | Asignada a: ${inc.assigneeName}` : ""} | Descripción: ${truncateWithEllipsis(richDocToPlainText(inc.description), 220)}`;
    }
    if (args.kind === "request") {
      if (!args.canRequests) return null;
      const docId = ctx.db.normalizeId("partRequests", args.id);
      if (!docId) return null;
      const req = await ctx.db.get(docId);
      if (!req || req.deletedAt !== undefined) return null;
      if (args.requestsOwnOnly && req.requesterId !== args.userId) return null;
      const statusLabel = STATUS_META[req.status]?.label ?? req.status;
      const items = req.lines.map((l) => `${l.quantity}x ${l.name}`).join(", ");
      return `Petición de repuesto ${req.reference} | Estado: ${statusLabel} | Solicitante: ${req.requesterName}${req.equipment ? ` | Equipo: ${req.equipment}` : ""} | Repuestos: ${truncateWithEllipsis(items, 180)}`;
    }
    if (!args.canPurchasing) return null;
    const docId = ctx.db.normalizeId("purchaseOrders", args.id);
    if (!docId) return null;
    const po = await ctx.db.get(docId);
    if (!po) return null;
    const statusLabel =
      PURCHASE_ORDER_STATUS_META[po.status]?.label ?? po.status;
    return `Orden de compra ${po.reference} | Estado: ${statusLabel} | Proveedor: ${po.supplier} | Líneas: ${po.lines.length}`;
  },
});

export const admitUserUsage = internalMutation({
  args: { userId: v.id("users"), limit: v.optional(v.number()) },
  handler: async (ctx, args): Promise<void> => {
    const now = Date.now();
    const limit = args.limit ?? AI_MAX_CALLS_PER_USER_HOUR;
    const existing = await ctx.db
      .query("aiUsageLimits")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();

    if (
      existing !== null &&
      now - existing.windowStart < AI_WINDOW_MS
    ) {
      const admission = admitAiUsage(existing.count, limit);
      if (!admission.allowed) {
        throw new ConvexError(admission.error!);
      }
      await ctx.db.patch(existing._id, { count: existing.count + 1 });
      return;
    }

    if (existing === null) {
      await ctx.db.insert("aiUsageLimits", {
        userId: args.userId,
        windowStart: now,
        count: 1,
      });
    } else {
      await ctx.db.patch(existing._id, { windowStart: now, count: 1 });
    }
  },
});

export const purgeExpiredUsage = internalMutation({
  args: {},
  handler: async (ctx): Promise<number> => {
    const cutoff = Date.now() - AI_WINDOW_MS;
    const rows = await ctx.db
      .query("aiUsageLimits")
      .withIndex("by_windowStart", (q) => q.lte("windowStart", cutoff))
      .take(PURGE_LIMIT);
    for (const row of rows) {
      await ctx.db.delete(row._id);
    }
    return rows.length;
  },
});

export const labelCatalogContext = internalQuery({
  args: {},
  handler: async (ctx) => {
    const models = await ctx.db.query("equipmentModels").collect();
    const brands = await ctx.db
      .query("catalogs")
      .withIndex("by_kind", (q) => q.eq("kind", "brand"))
      .collect();

    const brandSet = new Set<string>();
    for (const b of brands) {
      if (b.name.trim()) brandSet.add(b.name.trim());
    }
    for (const m of models) {
      if (m.brand?.trim()) brandSet.add(m.brand.trim());
    }

    return {
      models: models.map((m) => ({
        model: m.model,
        ...(m.brand ? { brand: m.brand } : {}),
        ...(m.name ? { equipmentKind: m.name } : {}),
      })),
      knownBrands: [...brandSet],
    };
  },
});

export const findEquipmentBySerial = internalQuery({
  args: { serialNumber: v.string() },
  handler: async (ctx, args) => {
    const needle = args.serialNumber.trim().toLowerCase();
    if (!needle) return null;
    const all = await ctx.db.query("equipment").collect();
    const match = all.find(
      (eq) => (eq.serialNumber ?? "").trim().toLowerCase() === needle,
    );
    if (!match) return null;
    return {
      id: String(match._id),
      ...(match.code ? { code: match.code } : {}),
      name: match.name,
      model: match.model,
    };
  },
});

export const recordAiUsage = internalMutation({
  args: {
    userId: v.optional(v.id("users")),
    userName: v.string(),
    task: v.union(
      v.literal("workshop_chat"),
      v.literal("incident_qa"),
      v.literal("label_scanner"),
      v.literal("mail_triage"),
    ),
    model: v.string(),
    promptTokens: v.number(),
    completionTokens: v.number(),
    totalTokens: v.number(),
    durationMs: v.number(),
    ok: v.boolean(),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("aiUsageLog", {
      ...args,
      createdAt: Date.now(),
    });
  },
});

export const checkMonthlyBudget = internalQuery({
  args: { budget: v.number() },
  handler: async (ctx, args): Promise<{ allowed: boolean; usedTokens: number }> => {
    if (args.budget <= 0) return { allowed: true, usedTokens: 0 };
    const now = new Date();
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const rows = await ctx.db
      .query("aiUsageLog")
      .withIndex("by_createdAt", (q) => q.gte("createdAt", monthStart))
      .collect();
    let usedTokens = 0;
    for (const r of rows) {
      usedTokens += r.totalTokens;
    }
    return { allowed: usedTokens < args.budget, usedTokens };
  },
});

const confirmPurchaseOrderArgs = {
  supplier: v.string(),
  notes: v.optional(v.string()),
  lines: v.array(
    v.object({
      code: v.optional(v.string()),
      name: v.string(),
      quantity: v.number(),
    }),
  ),
};

export const confirmProposedPurchaseOrder = mutation({
  args: confirmPurchaseOrderArgs,
  handler: secureMutation(
    {
      capability: "managePurchasing",
      identityMessage:
        "Debes iniciar sesión para confirmar órdenes de compra.",
      denyMessage:
        "No tienes permisos para crear órdenes de compra.",
    },
    confirmPurchaseOrderArgs,
    async (ctx, args, actor) => {
      const supplier = args.supplier.trim();
      if (!supplier) {
        throw new ConvexError("Indica un proveedor para la orden de compra.");
      }
      if (args.lines.length === 0) {
        throw new ConvexError("La orden propuesta no contiene líneas.");
      }

      const allParts = await ctx.db.query("spareParts").collect();
      const now = Date.now();
      const byName = actor.name?.trim() || actor.email?.trim() || "Compras";

      const orderLines = [];
      const requestRefs: Array<{ reference: string; requestedAt: number }> = [];

      for (const line of args.lines) {
        const codeNeedle = (line.code ?? "").trim().toLowerCase();
        const nameNeedle = line.name.trim().toLowerCase();
        const matched = allParts.find(
          (sp) =>
            (codeNeedle && sp.code.trim().toLowerCase() === codeNeedle) ||
            (nameNeedle && sp.name.trim().toLowerCase() === nameNeedle),
        );
        if (!matched) {
          throw new ConvexError(
            `No se encontró el repuesto «${line.name}» en el catálogo para generar la orden.`,
          );
        }
        const qty = Math.max(1, Math.round(line.quantity));
        const prRef = await freeReference(ctx, "purchaseRequest");
        const prId = await ctx.db.insert("purchaseRequests", {
          reference: prRef,
          requestReference: "REPOSICIÓN",
          requestDate: now,
          requesterName: byName,
          sparePartId: matched._id,
          code: matched.code,
          name: matched.name,
          unit: matched.unit,
          quantity: qty,
          supplier,
          status: PURCHASE_REQUEST_STATUSES.ORDERED,
          reason: "noStock",
          requestedAt: now,
          requestedBy: byName,
          createdAt: now,
        });
        requestRefs.push({ reference: "REPOSICIÓN", requestedAt: now });
        orderLines.push({
          purchaseRequestId: prId,
          requestReference: "REPOSICIÓN",
          requestDate: now,
          sparePartId: matched._id,
          code: matched.code,
          name: matched.name,
          unit: matched.unit,
          quantity: qty,
          receivedQuantity: 0,
        });
      }

      const orderRef = await freeReference(ctx, "purchaseOrder");
      const orderId = await ctx.db.insert("purchaseOrders", {
        reference: orderRef,
        supplier,
        status: PURCHASE_ORDER_STATUSES.PENDING,
        orderedAt: now,
        orderedBy: byName,
        createdAt: now,
        updatedAt: now,
        requestRefs,
        lines: orderLines,
        ...(args.notes?.trim() ? { notes: args.notes.trim() } : {}),
      });

      await ctx.scheduler.runAfter(0, internal.aiMemory.syncEntityChunk, {
        module: "purchasing",
        entityId: String(orderId),
      });

      return { id: orderId, reference: orderRef };
    },
  ),
});

export const usageSummary = query({
  args: {},
  handler: async (ctx) => {
    const member = await activeMemberDoc(ctx);
    if (!member || !isAdminUser(member)) {
      return null;
    }
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const rows = await ctx.db
      .query("aiUsageLog")
      .withIndex("by_createdAt", (q) => q.gte("createdAt", since))
      .order("desc")
      .take(1000);

    let totalCalls = 0;
    let errorCalls = 0;
    let promptTokens = 0;
    let completionTokens = 0;
    let totalTokens = 0;

    const byTask = new Map<
      string,
      { task: string; calls: number; errors: number; totalTokens: number }
    >();
    const byUser = new Map<
      string,
      { userName: string; calls: number; errors: number; totalTokens: number }
    >();

    for (const row of rows) {
      totalCalls += 1;
      if (!row.ok) errorCalls += 1;
      promptTokens += row.promptTokens;
      completionTokens += row.completionTokens;
      totalTokens += row.totalTokens;

      const t = byTask.get(row.task) ?? {
        task: row.task,
        calls: 0,
        errors: 0,
        totalTokens: 0,
      };
      t.calls += 1;
      if (!row.ok) t.errors += 1;
      t.totalTokens += row.totalTokens;
      byTask.set(row.task, t);

      const uKey = row.userId ? String(row.userId) : row.userName;
      const u = byUser.get(uKey) ?? {
        userName: row.userName,
        calls: 0,
        errors: 0,
        totalTokens: 0,
      };
      u.calls += 1;
      if (!row.ok) u.errors += 1;
      u.totalTokens += row.totalTokens;
      byUser.set(uKey, u);
    }

    return {
      totalCalls,
      errorCalls,
      promptTokens,
      completionTokens,
      totalTokens,
      byTask: [...byTask.values()].sort((a, b) => b.totalTokens - a.totalTokens),
      byUser: [...byUser.values()]
        .sort((a, b) => b.totalTokens - a.totalTokens)
        .slice(0, 8),
    };
  },
});

export const incidentsContext = internalQuery({
  args: {},
  handler: async (ctx): Promise<IncidentContextItem[]> => {
    const recent = await ctx.db
      .query("incidents")
      .withIndex("by_createdAt")
      .order("desc")
      .take(MAX_INCIDENT_CONTEXT);

    return recent
      .filter((item) => item.deletedAt === undefined)
      .map((item) => ({
        reference: item.reference,
        status: item.status,
        ...(item.equipmentKind ? { equipmentKind: item.equipmentKind } : {}),
        ...(item.model ? { model: item.model } : {}),
        ...(item.serialNumber ? { serialNumber: item.serialNumber } : {}),
        description: truncateWithEllipsis(richDocToPlainText(item.description), 320),
        reportedAt: item.reportedAt,
        ...(item.resolvedNote
          ? {
            resolutionNote: truncateWithEllipsis(
              richDocToPlainText(item.resolvedNote),
              240,
            ),
          }
          : {}),
      }));
  },
});

/**
 * Extrae marca, modelo, número de serie y tipo de equipo desde una foto de
 * etiqueta técnica usando DeepSeek Visión + pistas locales de código de barras.
 */
export const extractEquipmentLabel = action({
  args: {
    imageDataUrl: v.string(),
    detectedBarcodes: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args): Promise<EquipmentLabelExtraction> => {
    const member = await ctx.runQuery(internal.ai.activeMemberProfile, {});

    if (
      !args.imageDataUrl.startsWith("data:image/") ||
      args.imageDataUrl.length > AI_MAX_IMAGE_DATA_URL_BYTES
    ) {
      throw new ConvexError(
        "La imagen de la etiqueta no es válida o supera el tamaño máximo permitido.",
      );
    }

    const config = await ctx.runQuery(internal.aiSettings.resolved, {});
    if (
      !config.enabled ||
      config.apiKey.trim() === "" ||
      !config.tasks.labelScanner ||
      !isAiRoleAllowed(member.roles, config.allowedRoles)
    ) {
      throw new ConvexError(
        "El escáner IA de etiquetas no está habilitado para tu usuario o falta configurar DeepSeek en Ajustes.",
      );
    }

    await ctx.runMutation(internal.ai.admitUserUsage, {
      userId: member.userId,
      limit: config.rateLimitPerHour,
    });
    if (config.monthlyTokenBudget > 0) {
      const budgetCheck = await ctx.runQuery(internal.ai.checkMonthlyBudget, {
        budget: config.monthlyTokenBudget,
      });
      if (!budgetCheck.allowed) {
        throw new ConvexError(
          "Se ha alcanzado el presupuesto mensual de tokens de IA configurado por administración.",
        );
      }
    }

    const catalog = await ctx.runQuery(internal.ai.labelCatalogContext, {});
    const taskCfg = config.taskParams.label_scanner;
    const messages = buildEquipmentLabelMessages({
      imageDataUrl: args.imageDataUrl,
      detectedBarcodes: args.detectedBarcodes,
      knownBrands: catalog.knownBrands,
      customPrompt: taskCfg.customPrompt,
      variables: {
        usuario_nombre: member.name,
        usuario_rol: member.role,
        fecha_actual: new Date().toISOString().slice(0, 10),
      },
    });

    let raw: string;
    try {
      const res = await callDeepSeekJsonWithUsage({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model: config.visionModel,
        messages,
        maxTokens: taskCfg.maxTokens,
        temperature: taskCfg.temperature,
      });
      raw = res.content;
      await ctx.runMutation(internal.ai.recordAiUsage, {
        userId: member.userId,
        userName: member.name,
        task: "label_scanner",
        model: config.visionModel,
        ...res.usage,
        ok: true,
      });
    } catch (error) {
      await ctx.runMutation(internal.ai.recordAiUsage, {
        userId: member.userId,
        userName: member.name,
        task: "label_scanner",
        model: config.visionModel,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        durationMs: 0,
        ok: false,
        errorMessage:
          error instanceof Error ? error.message.slice(0, 200) : String(error),
      });
      throw error;
    }

    const parsed = parseEquipmentLabelResponse(raw);
    if (!parsed.ok) {
      throw new ConvexError(parsed.error);
    }

    const catalogMatch = matchCatalogEquipmentModel(
      parsed.value,
      catalog.models,
    );
    const existingEquipment = parsed.value.serialNumber
      ? ((await ctx.runQuery(internal.ai.findEquipmentBySerial, {
        serialNumber: parsed.value.serialNumber,
      })) ?? undefined)
      : undefined;
    return {
      ...parsed.value,
      ...(catalogMatch ? { catalogMatch } : {}),
      ...(existingEquipment ? { existingEquipment } : {}),
    };
  },
});

/**
 * Responde preguntas sobre el historial reciente de incidencias del taller
 * citando referencias reales verificadas.
 */
export const askIncidents = action({
  args: { question: v.string() },
  handler: async (ctx, args): Promise<IncidentQaAnswer> => {
    const member = await ctx.runQuery(internal.ai.activeMemberProfile, {});
    const question = args.question.trim();
    if (question === "") {
      throw new ConvexError("Escribe una pregunta sobre las incidencias.");
    }
    if (question.length > AI_MAX_QUESTION_LENGTH) {
      throw new ConvexError(
        `La pregunta es demasiado larga (máximo ${AI_MAX_QUESTION_LENGTH} caracteres).`,
      );
    }

    const config = await ctx.runQuery(internal.aiSettings.resolved, {});
    if (
      !config.enabled ||
      config.apiKey.trim() === "" ||
      !config.tasks.incidentQa ||
      !isAiRoleAllowed(member.roles, config.allowedRoles) ||
      !member.capabilities.incidents ||
      !config.enabledModules.includes("incidents")
    ) {
      throw new ConvexError(
        "El asistente IA de incidencias no está habilitado para tu usuario o no tienes permiso.",
      );
    }

    await ctx.runMutation(internal.ai.admitUserUsage, {
      userId: member.userId,
      limit: config.rateLimitPerHour,
    });
    if (config.monthlyTokenBudget > 0) {
      const budgetCheck = await ctx.runQuery(internal.ai.checkMonthlyBudget, {
        budget: config.monthlyTokenBudget,
      });
      if (!budgetCheck.allowed) {
        throw new ConvexError(
          "Se ha alcanzado el presupuesto mensual de tokens de IA configurado por administración.",
        );
      }
    }

    const incidents = await ctx.runQuery(internal.ai.incidentsContext, {});
    const validRefs = new Set(incidents.map((item) => item.reference));
    const memoryHits = await ctx.runQuery(internal.aiMemory.searchMemory, {
      userId: member.userId,
      query: question,
      allowedModules: ["incidents"],
      includeMailbox: false,
      limit: 6,
    });
    for (const chunk of memoryHits.chunks) {
      if (chunk.reference && !validRefs.has(chunk.reference)) {
        validRefs.add(chunk.reference);
        incidents.push({
          reference: chunk.reference,
          status: "histórico",
          description: chunk.compactText,
          reportedAt: Date.now(),
        });
      }
    }
    const taskCfg = config.taskParams.incident_qa;
    const messages = buildIncidentQaMessages({
      question,
      incidents,
      customPrompt: taskCfg.customPrompt,
      variables: {
        usuario_nombre: member.name,
        usuario_rol: member.role,
        fecha_actual: new Date().toISOString().slice(0, 10),
      },
    });

    let raw: string;
    try {
      const res = await callDeepSeekJsonWithUsage({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model: config.chatModel,
        messages,
        maxTokens: taskCfg.maxTokens,
        temperature: taskCfg.temperature,
      });
      raw = res.content;
      await ctx.runMutation(internal.ai.recordAiUsage, {
        userId: member.userId,
        userName: member.name,
        task: "incident_qa",
        model: config.chatModel,
        ...res.usage,
        ok: true,
      });
    } catch (error) {
      await ctx.runMutation(internal.ai.recordAiUsage, {
        userId: member.userId,
        userName: member.name,
        task: "incident_qa",
        model: config.chatModel,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        durationMs: 0,
        ok: false,
        errorMessage:
          error instanceof Error ? error.message.slice(0, 200) : String(error),
      });
      throw error;
    }

    const parsed = parseIncidentQaResponse(raw, validRefs);
    if (!parsed.ok) {
      throw new ConvexError(parsed.error);
    }
    return parsed.value;
  },
});

/**
 * Snapshot ligero de contadores + referencias válidas del taller para el chat.
 * Evita proyectar descripciones o líneas completas de las 5 tablas.
 */
export const workshopChatContext = internalQuery({
  args: {},
  handler: async (
    ctx,
  ): Promise<{
    counts: WorkshopContextSnapshot["counts"];
    validRefs: string[];
  }> => {
    const [
      allEquipment,
      allIncidents,
      allSpareParts,
      allRequests,
      allOrders,
    ] = await Promise.all([
      ctx.db.query("equipment").collect(),
      ctx.db.query("incidents").withIndex("by_createdAt").order("desc").collect(),
      ctx.db.query("spareParts").collect(),
      ctx.db.query("partRequests").order("desc").collect(),
      ctx.db.query("purchaseOrders").withIndex("by_orderedAt").order("desc").collect(),
    ]);

    let incidentsCount = 0;
    let openIncidentsCount = 0;
    const validRefs: string[] = [];

    for (const eq of allEquipment) {
      if (eq.code) validRefs.push(eq.code);
    }
    for (const inc of allIncidents) {
      if (inc.deletedAt !== undefined) continue;
      incidentsCount += 1;
      if (!isClosedIncident(inc.status)) openIncidentsCount += 1;
      validRefs.push(inc.reference);
    }
    let lowStockPartsCount = 0;
    for (const sp of allSpareParts) {
      if (sp.stock <= sp.minStock) lowStockPartsCount += 1;
      validRefs.push(sp.code);
    }
    let requestsCount = 0;
    for (const req of allRequests) {
      if (req.deletedAt !== undefined) continue;
      requestsCount += 1;
      validRefs.push(req.reference);
    }
    for (const po of allOrders) {
      validRefs.push(po.reference);
    }

    return {
      counts: {
        equipment: allEquipment.length,
        incidents: incidentsCount,
        openIncidents: openIncidentsCount,
        spareParts: allSpareParts.length,
        lowStockParts: lowStockPartsCount,
        partRequests: requestsCount,
        purchaseOrders: allOrders.length,
      },
      validRefs,
    };
  },
});

/**
 * Snapshot ligero de contadores + referencias válidas del taller.
 */
export const workshopContext = internalQuery({
  args: {},
  handler: async (ctx): Promise<WorkshopContextSnapshot> => {
    const [
      allEquipment,
      allIncidents,
      allSpareParts,
      allRequests,
      allOrders,
    ] = await Promise.all([
      ctx.db.query("equipment").collect(),
      ctx.db.query("incidents").withIndex("by_createdAt").order("desc").collect(),
      ctx.db.query("spareParts").collect(),
      ctx.db.query("partRequests").order("desc").collect(),
      ctx.db.query("purchaseOrders").withIndex("by_orderedAt").order("desc").collect(),
    ]);

    const activeIncidents = allIncidents.filter(
      (item) => item.deletedAt === undefined,
    );
    const activeRequests = allRequests.filter(
      (item) => item.deletedAt === undefined,
    );
    const lowStockParts = allSpareParts.filter(
      (sp) => sp.stock <= sp.minStock,
    );

    return {
      counts: {
        equipment: allEquipment.length,
        incidents: activeIncidents.length,
        openIncidents: activeIncidents.filter(
          (i) => !isClosedIncident(i.status),
        ).length,
        spareParts: allSpareParts.length,
        lowStockParts: lowStockParts.length,
        partRequests: activeRequests.length,
        purchaseOrders: allOrders.length,
      },
      equipment: allEquipment.map((eq) => ({
        ...(eq.code ? { code: eq.code } : {}),
        name: eq.name,
        model: eq.model,
      })),
      incidents: activeIncidents.map((item) => ({
        reference: item.reference,
        status: item.status,
        description: "",
        reportedAt: item.reportedAt,
      })),
      spareParts: allSpareParts.map((sp) => ({
        code: sp.code,
        name: sp.name,
        category: sp.category,
        stock: sp.stock,
        minStock: sp.minStock,
        unit: sp.unit,
      })),
      partRequests: activeRequests.map((req) => ({
        reference: req.reference,
        status: req.status,
        priority: req.priority,
        requesterName: req.requesterName,
        summary: "",
      })),
      purchaseOrders: allOrders.map((po) => ({
        reference: po.reference,
        status: po.status,
        supplier: po.supplier,
        orderedAt: po.orderedAt,
        itemsCount: po.lines.length,
      })),
    };
  },
});

async function dispatchWorkshopTool(
  ctx: ActionCtx,
  name: string,
  rawArgs: string,
  allowedNames: ReadonlySet<string>,
  actor: {
    userId: Id<"users">;
    allowedModules: string[];
    canViewMailbox: boolean;
    canParts: boolean;
    canEquipment: boolean;
    canIncidents: boolean;
    requestsOwnOnly: boolean;
  },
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

  switch (name) {
    case "get_workshop_stats":
      return JSON.stringify(
        await ctx.runQuery(internal._ai.workshopTools.queryStats, {}),
      );
    case "search_equipment":
      return recordTable(
        await ctx.runQuery(internal._ai.workshopTools.queryEquipment, {
          query: strArg("query"),
        }),
      );
    case "get_equipment_history":
      return JSON.stringify(
        await ctx.runQuery(internal._ai.workshopTools.queryEquipmentHistory, {
          codeOrModel: strArg("codeOrModel") ?? "",
          canIncidents: actor.canIncidents,
          canParts: actor.canParts,
        }),
      );
    case "search_incidents":
      return recordTable(
        await ctx.runQuery(internal._ai.workshopTools.queryIncidents, {
          query: strArg("query"),
          onlyOpen: strArg("onlyOpen") === "true",
          assigneeId: strArg("mineOnly") === "true" ? actor.userId : undefined,
        }),
      );
    case "search_spare_parts":
      return recordTable(
        await ctx.runQuery(internal._ai.workshopTools.querySpareParts, {
          query: strArg("query"),
          lowStockOnly: strArg("lowStockOnly") === "true",
        }),
      );
    case "search_part_requests":
      return recordTable(
        await ctx.runQuery(internal._ai.workshopTools.queryPartRequests, {
          query: strArg("query"),
          requesterId:
            actor.requestsOwnOnly || strArg("mineOnly") === "true"
              ? actor.userId
              : undefined,
        }),
      );
    case "search_purchase_orders":
      return recordTable(
        await ctx.runQuery(internal._ai.workshopTools.queryPurchasing, {
          query: strArg("query"),
        }),
      );
    case "search_manuals":
      return recordTable(
        await ctx.runQuery(internal._ai.workshopTools.queryManuals, {
          query: strArg("query"),
        }),
      );
    case "search_workshop_memory":
      return JSON.stringify(
        await ctx.runAction(internal.aiMemory.searchMemoryHybrid, {
          userId: actor.userId,
          query: strArg("query") ?? "",
          allowedModules: actor.allowedModules,
          includeMailbox: actor.canViewMailbox,
        }),
      );
    case "search_mailbox":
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
    case "search_movements":
      return JSON.stringify(
        await ctx.runQuery(internal._ai.workshopTools.queryMovements, {
          query: strArg("query"),
          canParts: actor.canParts,
          canEquipment: actor.canEquipment,
        }),
      );
    default:
      return JSON.stringify({ error: `Herramienta desconocida: ${name}` });
  }
}

/**
 * Chat asistente global sobre los datos operativos del taller con Tool Calling
 * bajo demanda y filtrado estricto por permisos CASL.
 */
export const askWorkshop = action({
  args: {
    question: v.string(),
    activeView: v.optional(v.string()),
    openRecord: v.optional(
      v.object({
        kind: v.union(
          v.literal("incident"),
          v.literal("request"),
          v.literal("purchaseOrder"),
        ),
        id: v.string(),
      }),
    ),
    debug: v.optional(v.boolean()),
    history: v.optional(
      v.array(
        v.object({
          role: v.union(v.literal("user"), v.literal("assistant")),
          content: v.string(),
        }),
      ),
    ),
  },
  handler: async (ctx, args): Promise<WorkshopQaAnswer> => {
    const member = await ctx.runQuery(internal.ai.activeMemberProfile, {});
    const question = args.question.trim();
    if (question === "") {
      throw new ConvexError("Escribe una pregunta para el asistente del taller.");
    }
    if (question.length > AI_MAX_QUESTION_LENGTH) {
      throw new ConvexError(
        `La pregunta es demasiado larga (máximo ${AI_MAX_QUESTION_LENGTH} caracteres).`,
      );
    }

    const config = await ctx.runQuery(internal.aiSettings.resolved, {});
    if (
      !config.enabled ||
      config.apiKey.trim() === "" ||
      !config.tasks.workshopChat ||
      !isAiRoleAllowed(member.roles, config.allowedRoles)
    ) {
      throw new ConvexError(
        "El chat asistente IA no está habilitado para tu usuario o falta configurar DeepSeek en Ajustes.",
      );
    }

    await ctx.runMutation(internal.ai.admitUserUsage, {
      userId: member.userId,
      limit: config.rateLimitPerHour,
    });
    if (config.monthlyTokenBudget > 0) {
      const budgetCheck = await ctx.runQuery(internal.ai.checkMonthlyBudget, {
        budget: config.monthlyTokenBudget,
      });
      if (!budgetCheck.allowed) {
        throw new ConvexError(
          "Se ha alcanzado el presupuesto mensual de tokens de IA configurado por administración.",
        );
      }
    }

    const chatCtx = await ctx.runQuery(internal.ai.workshopChatContext, {});
    const validRefs = new Set<string>(chatCtx.validRefs);
    const context: WorkshopContextSnapshot = {
      counts: chatCtx.counts,
      equipment: [],
      incidents: [],
      spareParts: [],
      partRequests: [],
      purchaseOrders: [],
    };

    const allowedTools = resolveAllowedAiTools(
      config.enabledModules,
      member.capabilities,
    ).filter(
      (tool) =>
        tool.function.name !== "search_mailbox" || member.canViewMailbox,
    );
    const allowedToolNames = new Set(allowedTools.map((t) => t.function.name));
    const allowedModuleList = config.enabledModules.filter(
      (m) => member.capabilities[m],
    );

    const openRecordSummary = args.openRecord
      ? ((await ctx.runQuery(internal.ai.openRecordContext, {
        kind: args.openRecord.kind,
        id: args.openRecord.id,
        userId: member.userId,
        canIncidents: member.capabilities.incidents,
        canRequests: member.capabilities.requests,
        requestsOwnOnly: member.requestsOwnOnly,
        canPurchasing: member.capabilities.purchasing,
      })) ?? undefined)
      : undefined;

    const taskCfg = config.taskParams.workshop_chat;
    const messages = buildWorkshopChatMessages({
      question,
      history: compactChatTurns(args.history ?? []),
      context,
      openRecordSummary,
      customPrompt: taskCfg.customPrompt,
      variables: {
        usuario_nombre: member.name,
        usuario_rol: member.role,
        fecha_actual: new Date().toISOString().slice(0, 10),
        vista_actual: args.activeView?.trim() || "Panel",
      },
    });

    const collectDebug = args.debug === true && member.isAdmin;
    const collectedTables: AiResultTable[] = [];
    let content: string;
    let usedTools: string[];
    let debugTrace: Awaited<ReturnType<typeof callDeepSeekWithTools>>["debugTrace"];
    try {
      const res = await callDeepSeekWithTools({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model: config.chatModel,
        messages,
        maxTokens: taskCfg.maxTokens,
        temperature: taskCfg.temperature,
        tools: allowedTools,
        collectDebug,
        executeTool: (name, rawArgs) =>
          dispatchWorkshopTool(
            ctx,
            name,
            rawArgs,
            allowedToolNames,
            {
              userId: member.userId,
              allowedModules: allowedModuleList,
              canViewMailbox: member.canViewMailbox,
              canParts: member.capabilities.parts,
              canEquipment: member.capabilities.equipment,
              canIncidents: member.capabilities.incidents,
              requestsOwnOnly: member.requestsOwnOnly,
            },
            collectedTables,
          ),
      });
      content = res.content;
      usedTools = res.usedTools;
      debugTrace = res.debugTrace;
      await ctx.runMutation(internal.ai.recordAiUsage, {
        userId: member.userId,
        userName: member.name,
        task: "workshop_chat",
        model: config.chatModel,
        ...res.usage,
        ok: true,
      });
    } catch (error) {
      await ctx.runMutation(internal.ai.recordAiUsage, {
        userId: member.userId,
        userName: member.name,
        task: "workshop_chat",
        model: config.chatModel,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        durationMs: 0,
        ok: false,
        errorMessage:
          error instanceof Error ? error.message.slice(0, 200) : String(error),
      });
      throw error;
    }

    const parsed = parseWorkshopQaResponse(content, validRefs);
    if (!parsed.ok) {
      if (collectDebug) {
        return {
          answer: `⚠️ ${parsed.error}\n\nRespuesta cruda del modelo:\n${content}`,
          citedReferences: [],
          usedTools,
          ...(collectedTables.length > 0 ? { tables: collectedTables } : {}),
          ...(debugTrace ? { debugTrace } : {}),
        };
      }
      throw new ConvexError(parsed.error);
    }
    return {
      ...parsed.value,
      usedTools,
      ...(collectedTables.length > 0 ? { tables: collectedTables } : {}),
      ...(debugTrace ? { debugTrace } : {}),
    };
  },
});
