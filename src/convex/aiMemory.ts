import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { fetchEmbeddingVector } from "./_ai/embeddings";
import { createOrReuseJob } from "./backgroundJobs";
import { JOB_STATUS, isCancelledJobStatus } from "../lib/backgroundJobs";
import { AI_EMBEDDING_DIMENSIONS } from "../lib/ai/limits";
import { richDocToPlainText } from "../lib/richDoc";
import {
  formatEquipmentChunk,
  formatEquipmentMovementChunk,
  formatIncidentChunk,
  formatMailChunk,
  formatPartChunk,
  formatPurchaseOrderChunk,
  formatRequestChunk,
  formatStockMovementChunk,
  planMemoryChunkDiff,
  rankMemoryChunks,
  reciprocalRankFusion,
  type AiMemoryModule,
  type MemoryChunkDraft,
} from "../lib/ai/memory";
import { requireMailboxMember } from "./mailAccounts";
import { memberStatus, requireAdmin } from "./permissions";
import { isAdminUser } from "../lib/roles";
import { safeSlice } from "../lib/text";

const moduleValidator = v.union(
  v.literal("incidents"),
  v.literal("equipment"),
  v.literal("parts"),
  v.literal("requests"),
  v.literal("purchasing"),
  v.literal("manuals"),
  v.literal("movements"),
  v.literal("mailbox"),
);

export const upsertChunk = internalMutation({
  args: {
    scope: v.union(v.literal("shared"), v.literal("mailbox")),
    ownerUserId: v.optional(v.id("users")),
    module: moduleValidator,
    entityId: v.string(),
    reference: v.string(),
    title: v.string(),
    compactText: v.string(),
    tags: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("aiKnowledgeChunks")
      .withIndex("by_entity", (q) =>
        q.eq("module", args.module).eq("entityId", args.entityId),
      )
      .first();

    if (
      existing &&
      existing.scope === args.scope &&
      existing.ownerUserId === args.ownerUserId &&
      existing.reference === args.reference &&
      existing.title === args.title &&
      existing.compactText === args.compactText &&
      existing.tags.length === args.tags.length &&
      existing.tags.every((tag, idx) => tag === args.tags[idx])
    ) {
      return existing._id;
    }

    const record = {
      scope: args.scope,
      ownerUserId: args.ownerUserId,
      module: args.module,
      entityId: args.entityId,
      reference: args.reference,
      title: args.title,
      compactText: args.compactText,
      tags: args.tags,
      updatedAt: Date.now(),
    };

    if (existing) {
      await ctx.db.patch(existing._id, {
        ...record,
        ...(existing.compactText !== args.compactText
          ? { embedding: undefined }
          : {}),
      });
      return existing._id;
    }
    return await ctx.db.insert("aiKnowledgeChunks", record);
  },
});

export const removeChunk = internalMutation({
  args: {
    module: moduleValidator,
    entityId: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("aiKnowledgeChunks")
      .withIndex("by_entity", (q) =>
        q.eq("module", args.module).eq("entityId", args.entityId),
      )
      .first();
    if (existing) {
      await ctx.db.delete(existing._id);
    }
  },
});

async function applyMemoryChunkDiff(
  ctx: MutationCtx,
  existing: readonly Doc<"aiKnowledgeChunks">[],
  desired: readonly MemoryChunkDraft[],
  ownerUserId?: Id<"users">,
): Promise<number> {
  const now = Date.now();
  const diff = planMemoryChunkDiff(existing, desired);

  for (const id of diff.toDelete) {
    await ctx.db.delete(id);
  }
  for (const { id, draft, clearEmbedding } of diff.toPatch) {
    await ctx.db.patch(id, {
      ...draft,
      ...(ownerUserId !== undefined ? { ownerUserId } : {}),
      updatedAt: now,
      ...(clearEmbedding ? { embedding: undefined } : {}),
    });
  }
  for (const draft of diff.toInsert) {
    await ctx.db.insert("aiKnowledgeChunks", {
      ...draft,
      ...(ownerUserId !== undefined ? { ownerUserId } : {}),
      updatedAt: now,
    });
  }

  return desired.length;
}

async function executeWorkshopRebuild(ctx: MutationCtx): Promise<number> {
  const [
    existingChunks,
    incidents,
    equipment,
    parts,
    manuals,
    requests,
    orders,
    stockMovs,
    eqMovs,
  ] = await Promise.all([
    ctx.db.query("aiKnowledgeChunks").collect(),
    ctx.db.query("incidents").collect(),
    ctx.db.query("equipment").collect(),
    ctx.db.query("spareParts").collect(),
    ctx.db.query("manuals").collect(),
    ctx.db.query("partRequests").collect(),
    ctx.db.query("purchaseOrders").collect(),
    ctx.db
      .query("stockMovements")
      .withIndex("by_createdAt")
      .order("desc")
      .take(200),
    ctx.db
      .query("equipmentMovements")
      .withIndex("by_createdAt")
      .order("desc")
      .take(200),
  ]);

  const desired: MemoryChunkDraft[] = [];

  for (const inc of incidents) {
    if (inc.deletedAt !== undefined || inc.archivedAt !== undefined) continue;
    desired.push(
      formatIncidentChunk({
        id: inc._id,
        reference: inc.reference,
        status: inc.status,
        severity: inc.severity,
        equipmentKind: inc.equipmentKind,
        model: inc.model,
        serialNumber: inc.serialNumber,
        description: richDocToPlainText(inc.description),
        resolution: inc.resolvedNote
          ? richDocToPlainText(inc.resolvedNote)
          : undefined,
      }),
    );
  }

  for (const eq of equipment) {
    desired.push(
      formatEquipmentChunk({
        id: eq._id,
        code: eq.code ?? eq._id,
        name: eq.name,
        brand: eq.brand,
        model: eq.model,
        serialNumber: eq.serialNumber,
        location: eq.location,
        decommissionDate: eq.decommissionDate,
      }),
    );
  }

  for (const part of parts) {
    desired.push(
      formatPartChunk({
        id: part._id,
        code: part.code,
        name: part.name,
        category: part.category,
        stock: part.stock,
        minStock: part.minStock,
        unit: part.unit,
        location: part.location,
        supplier: part.supplier,
        partNumber: part.partNumber,
      }),
    );
  }

  for (const manual of manuals) {
    desired.push({
      scope: "shared",
      module: "manuals",
      entityId: manual._id,
      reference: manual.title,
      title: manual.title,
      compactText: `[Manual | ${manual.type}] ${manual.title}${manual.brand ? ` · ${manual.brand}` : ""}${manual.model ? ` ${manual.model}` : ""}`,
      tags: [manual.type, manual.brand ?? ""].filter(Boolean),
    });
  }

  for (const req of requests) {
    if (req.deletedAt !== undefined || req.archivedAt !== undefined) continue;
    desired.push(
      formatRequestChunk({
        id: req._id,
        reference: req.reference,
        status: req.status,
        priority: req.priority,
        requesterName: req.requesterName,
        equipment: req.equipment,
        linesSummary: req.lines.map((l) => `${l.quantity}x ${l.name}`).join(", "),
      }),
    );
  }

  for (const po of orders) {
    desired.push(
      formatPurchaseOrderChunk({
        id: po._id,
        reference: po.reference,
        status: po.status,
        supplier: po.supplier,
        linesSummary: po.lines.map((l) => `${l.quantity}x ${l.name}`).join(", "),
      }),
    );
  }

  for (const mov of stockMovs) {
    desired.push(
      formatStockMovementChunk({
        id: mov._id,
        partCode: mov.partCode,
        partName: mov.partName,
        kind: mov.kind,
        delta: mov.delta,
        actorName: mov.actorName,
        reason: mov.reason,
      }),
    );
  }

  for (const mov of eqMovs) {
    desired.push(
      formatEquipmentMovementChunk({
        id: mov._id,
        equipmentCode: mov.equipmentCode,
        equipmentName: mov.equipmentName,
        kind: mov.kind,
        fromLocation: mov.fromLocation,
        toLocation: mov.toLocation,
        actorName: mov.actorName,
        note: mov.note,
      }),
    );
  }

  const existingShared = existingChunks.filter((c) => c.scope === "shared");
  return await applyMemoryChunkDiff(ctx, existingShared, desired);
}

export const rebuildWorkshopIndex = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx, "reindexar la memoria de la IA");
    const indexed = await executeWorkshopRebuild(ctx);
    return { indexed };
  },
});

/** Inicia la reindexación completa de la memoria IA del taller en segundo plano. */
export const startRebuildWorkshopIndex = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireAdmin(ctx, "reindexar la memoria de la IA");
    const { jobId, reused } = await createOrReuseJob(ctx, {
      userId: user._id,
      type: "ai_memory_workshop",
      title: "Indexación de memoria IA",
      detail: "Indexando módulos del taller…",
      dedupeKey: "ai_memory_workshop",
    });
    if (!reused) {
      await ctx.scheduler.runAfter(0, internal.aiMemory.runRebuildWorkshopJob, {
        jobId,
      });
    }
    return { jobId, reused };
  },
});

export const runRebuildWorkshopJob = internalMutation({
  args: { jobId: v.id("backgroundJobs") },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || isCancelledJobStatus(job.status)) return;
    try {
      const now = Date.now();
      await ctx.db.patch(args.jobId, {
        status: JOB_STATUS.RUNNING,
        updatedAt: now,
      });
      const indexed = await executeWorkshopRebuild(ctx);
      const doneAt = Date.now();
      await ctx.db.patch(args.jobId, {
        status: JOB_STATUS.COMPLETED,
        processed: indexed,
        total: indexed,
        detail: `${indexed} fragmentos compactos indexados.`,
        updatedAt: doneAt,
        finishedAt: doneAt,
      });
      await scheduleVectorizeIfEnabled(ctx);
    } catch (error) {
      const doneAt = Date.now();
      await ctx.db.patch(args.jobId, {
        status: JOB_STATUS.FAILED,
        error:
          error instanceof Error
            ? error.message
            : "Error al reindexar la memoria del taller.",
        updatedAt: doneAt,
        finishedAt: doneAt,
      });
    }
  },
});

async function executeMailboxRebuild(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<number> {
  const [user, accounts, existing] = await Promise.all([
    ctx.db.get(userId),
    ctx.db
      .query("mailAccounts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    ctx.db
      .query("aiKnowledgeChunks")
      .withIndex("by_owner", (q) =>
        q.eq("ownerUserId", userId).eq("module", "mailbox"),
      )
      .collect(),
  ]);

  if (user?.aiMailboxExcluded || accounts.length === 0) {
    return await applyMemoryChunkDiff(ctx, existing, [], userId);
  }

  const perAccountLimit = Math.max(80, Math.floor(400 / accounts.length));
  const headerGroups = await Promise.all(
    accounts.map((acc) =>
      ctx.db
        .query("mailHeaders")
        .withIndex("by_account", (q) => q.eq("accountId", acc._id))
        .order("desc")
        .take(perAccountLimit),
    ),
  );
  const headers = headerGroups
    .flat()
    .sort((a, b) => b.date - a.date)
    .slice(0, 400);

  const desired: MemoryChunkDraft[] = [];
  for (const h of headers) {
    if (h.deletedRemoteAt !== undefined) continue;
    desired.push(
      formatMailChunk({
        messageId: h.messageId,
        subject: h.subject,
        fromName: h.fromName,
        fromAddress: h.fromAddress,
        snippet: h.snippet,
        tags: h.tags,
      }),
    );
  }

  return await applyMemoryChunkDiff(ctx, existing, desired, userId);
}

/** Permite al usuario excluir o incluir su buzón de correo en la indexación IA. */
export const setMyMailboxAiExcluded = mutation({
  args: { excluded: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireMailboxMember(ctx);
    await ctx.db.patch(user._id, { aiMailboxExcluded: args.excluded });
    if (args.excluded) {
      await executeMailboxRebuild(ctx, user._id);
    }
    return { excluded: args.excluded };
  },
});

/** Sincronización incremental de un único registro (petición, compra o incidencia). */
export const syncEntityChunk = internalMutation({
  args: {
    module: v.union(
      v.literal("incidents"),
      v.literal("requests"),
      v.literal("purchasing"),
    ),
    entityId: v.string(),
  },
  handler: async (ctx, args): Promise<void> => {
    const existing = await ctx.db
      .query("aiKnowledgeChunks")
      .withIndex("by_entity", (q) =>
        q.eq("module", args.module).eq("entityId", args.entityId),
      )
      .collect();

    let draft: MemoryChunkDraft | null = null;
    if (args.module === "incidents") {
      const id = ctx.db.normalizeId("incidents", args.entityId);
      const inc = id ? await ctx.db.get(id) : null;
      if (inc && inc.deletedAt === undefined && inc.archivedAt === undefined) {
        draft = formatIncidentChunk({
          id: inc._id,
          reference: inc.reference,
          status: inc.status,
          severity: inc.severity,
          equipmentKind: inc.equipmentKind,
          model: inc.model,
          serialNumber: inc.serialNumber,
          description: richDocToPlainText(inc.description),
          resolution: inc.resolvedNote
            ? richDocToPlainText(inc.resolvedNote)
            : undefined,
        });
      }
    } else if (args.module === "requests") {
      const id = ctx.db.normalizeId("partRequests", args.entityId);
      const req = id ? await ctx.db.get(id) : null;
      if (req && req.deletedAt === undefined && req.archivedAt === undefined) {
        draft = formatRequestChunk({
          id: req._id,
          reference: req.reference,
          status: req.status,
          priority: req.priority,
          requesterName: req.requesterName,
          equipment: req.equipment,
          linesSummary: req.lines.map((l) => `${l.quantity}x ${l.name}`).join(", "),
        });
      }
    } else {
      const id = ctx.db.normalizeId("purchaseOrders", args.entityId);
      const po = id ? await ctx.db.get(id) : null;
      if (po) {
        draft = formatPurchaseOrderChunk({
          id: po._id,
          reference: po.reference,
          status: po.status,
          supplier: po.supplier,
          linesSummary: po.lines.map((l) => `${l.quantity}x ${l.name}`).join(", "),
        });
      }
    }

    await applyMemoryChunkDiff(ctx, existing, draft ? [draft] : []);
  },
});

export const rebuildMyMailboxIndex = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireMailboxMember(ctx);
    const indexed = await executeMailboxRebuild(ctx, user._id);
    return { indexed };
  },
});

/** Inicia la indexación privada de correos en memoria IA en segundo plano. */
export const startRebuildMyMailboxIndex = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireMailboxMember(ctx);
    const { jobId, reused } = await createOrReuseJob(ctx, {
      userId: user._id,
      type: "ai_memory_mailbox",
      title: "Indexación de correos en IA",
      detail: "Indexando cabeceras del buzón…",
      dedupeKey: `ai_memory_mailbox:${user._id}`,
    });
    if (!reused) {
      await ctx.scheduler.runAfter(0, internal.aiMemory.runRebuildMailboxJob, {
        jobId,
        userId: user._id,
      });
    }
    return { jobId, reused };
  },
});

export const runRebuildMailboxJob = internalMutation({
  args: { jobId: v.id("backgroundJobs"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || isCancelledJobStatus(job.status)) return;
    try {
      await ctx.db.patch(args.jobId, {
        status: JOB_STATUS.RUNNING,
        updatedAt: Date.now(),
      });
      const indexed = await executeMailboxRebuild(ctx, args.userId);
      const doneAt = Date.now();
      await ctx.db.patch(args.jobId, {
        status: JOB_STATUS.COMPLETED,
        processed: indexed,
        total: indexed,
        detail: `${indexed} correos indexados en tu memoria privada.`,
        updatedAt: doneAt,
        finishedAt: doneAt,
      });
      await scheduleVectorizeIfEnabled(ctx);
    } catch (error) {
      const doneAt = Date.now();
      await ctx.db.patch(args.jobId, {
        status: JOB_STATUS.FAILED,
        error:
          error instanceof Error
            ? error.message
            : "Error al indexar los correos.",
        updatedAt: doneAt,
        finishedAt: doneAt,
      });
    }
  },
});

export const searchMemory = internalQuery({
  args: {
    userId: v.id("users"),
    query: v.string(),
    allowedModules: v.array(v.string()),
    includeMailbox: v.boolean(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const allowed = new Set(args.allowedModules as AiMemoryModule[]);
    if (allowed.has("parts") || allowed.has("equipment")) {
      allowed.add("movements");
    }
    const limit = Math.min(12, Math.max(1, args.limit ?? 8));

    const ftsWorkshop = await ctx.db
      .query("aiKnowledgeChunks")
      .withSearchIndex("search_text", (q) =>
        q.search("compactText", args.query).eq("scope", "shared"),
      )
      .take(25);

    const ftsFiltered = ftsWorkshop.filter((c) => allowed.has(c.module));

    const ftsMailbox = args.includeMailbox
      ? await ctx.db
          .query("aiKnowledgeChunks")
          .withSearchIndex("search_text", (q) =>
            q
              .search("compactText", args.query)
              .eq("scope", "mailbox")
              .eq("ownerUserId", args.userId),
          )
          .take(10)
      : [];

    // BM25 + sinónimos sobre un muestreo reciente para capturar sinónimos que FTS literal no vea
    const recentWorkshop = (
      await ctx.db
        .query("aiKnowledgeChunks")
        .withIndex("by_updatedAt")
        .order("desc")
        .take(250)
    ).filter(
      (c) =>
        (c.scope === "shared" && allowed.has(c.module)) ||
        (args.includeMailbox &&
          c.scope === "mailbox" &&
          c.ownerUserId === args.userId),
    );

    const bm25Hits = rankMemoryChunks(recentWorkshop, args.query, limit);
    const ftsHits = [...ftsFiltered, ...ftsMailbox];

    const fused = reciprocalRankFusion([bm25Hits, ftsHits], limit);

    const facts = (
      await ctx.db
        .query("aiMemoryFacts")
        .withIndex("by_active", (q) => q.eq("active", true))
        .collect()
    ).filter(
      (f) => f.module === "general" || allowed.has(f.module as AiMemoryModule),
    );

    const rankedFacts = rankMemoryChunks(
      facts.map((f) => ({
        entityId: f._id,
        compactText: `[${f.title}] ${f.fact}`,
        tags: [f.module, f.sourceRef ?? ""].filter(Boolean),
        updatedAt: f.createdAt,
      })),
      args.query,
      4,
    );

    return {
      chunks: fused.map((c) => ({
        module: c.module,
        reference: c.reference,
        title: c.title,
        compactText: c.compactText,
      })),
      facts: rankedFacts.map((f) => f.compactText),
    };
  },
});

export const memoryStats = query({
  args: {},
  handler: async (ctx) => {
    const status = await memberStatus(ctx);
    if (!status.user || !isAdminUser(status.user)) {
      return null;
    }
    const chunks = await ctx.db.query("aiKnowledgeChunks").collect();
    const facts = await ctx.db.query("aiMemoryFacts").collect();
    return {
      totalChunks: chunks.length,
      workshopChunks: chunks.filter((c) => c.scope === "shared").length,
      mailboxChunks: chunks.filter((c) => c.scope === "mailbox").length,
      embeddedChunks: chunks.filter(
        (c) =>
          Array.isArray(c.embedding) &&
          c.embedding.length === AI_EMBEDDING_DIMENSIONS,
      ).length,
      factsCount: facts.filter((f) => f.active).length,
    };
  },
});

const VECTORIZE_BATCH_SIZE = 25;

type PendingEmbeddingBatch = {
  totalChunks: number;
  totalPending: number;
  batch: Array<{ id: Id<"aiKnowledgeChunks">; text: string }>;
};

export const listPendingEmbeddingChunks = internalQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args): Promise<PendingEmbeddingBatch> => {
    const limit = Math.min(50, Math.max(1, args.limit ?? VECTORIZE_BATCH_SIZE));
    const all = await ctx.db.query("aiKnowledgeChunks").collect();
    const pending = all.filter(
      (c) =>
        !Array.isArray(c.embedding) ||
        c.embedding.length !== AI_EMBEDDING_DIMENSIONS,
    );
    return {
      totalChunks: all.length,
      totalPending: pending.length,
      batch: pending.slice(0, limit).map((c) => ({
        id: c._id,
        text: safeSlice(`${c.title}\n${c.compactText}`, 2000),
      })),
    };
  },
});

export const getChunksByIds = internalQuery({
  args: { ids: v.array(v.id("aiKnowledgeChunks")) },
  handler: async (ctx, args) => {
    const docs = await Promise.all(args.ids.map((id) => ctx.db.get(id)));
    return docs.filter((d): d is Doc<"aiKnowledgeChunks"> => d !== null);
  },
});

export const patchChunkEmbeddings = internalMutation({
  args: {
    updates: v.array(
      v.object({
        id: v.id("aiKnowledgeChunks"),
        embedding: v.array(v.float64()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    for (const item of args.updates) {
      await ctx.db.patch(item.id, { embedding: item.embedding });
    }
  },
});

export const updateVectorJobStatus = internalMutation({
  args: {
    jobId: v.id("backgroundJobs"),
    status: v.string(),
    processed: v.optional(v.number()),
    total: v.optional(v.number()),
    detail: v.optional(v.string()),
    error: v.optional(v.string()),
    finished: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || isCancelledJobStatus(job.status)) return false;
    const now = Date.now();
    await ctx.db.patch(args.jobId, {
      status: args.status,
      ...(args.processed !== undefined ? { processed: args.processed } : {}),
      ...(args.total !== undefined ? { total: args.total } : {}),
      ...(args.detail !== undefined ? { detail: args.detail } : {}),
      ...(args.error !== undefined ? { error: args.error } : {}),
      updatedAt: now,
      ...(args.finished ? { finishedAt: now } : {}),
    });
    return true;
  },
});

/** Inicia la vectorización en segundo plano de los fragmentos pendientes. */
export const startVectorizePending = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireAdmin(ctx, "vectorizar la memoria de la IA");
    const { jobId, reused } = await createOrReuseJob(ctx, {
      userId: user._id,
      type: "ai_memory_vectors",
      title: "Vectorización semántica de memoria IA",
      detail: "Generando embeddings pendientes…",
      dedupeKey: "ai_memory_vectors",
    });
    if (!reused) {
      await ctx.scheduler.runAfter(0, internal.aiMemory.runVectorizePendingJob, {
        jobId,
      });
    }
    return { jobId, reused };
  },
});

export const runVectorizePendingJob = internalAction({
  args: {
    jobId: v.optional(v.id("backgroundJobs")),
    alreadyProcessed: v.optional(v.number()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ processed: number; remaining: number }> => {
    const config = await ctx.runQuery(internal.aiSettings.resolved, {});
    if (!config.embeddingEnabled || !config.embeddingBaseUrl.trim()) {
      if (args.jobId) {
        await ctx.runMutation(internal.aiMemory.updateVectorJobStatus, {
          jobId: args.jobId,
          status: JOB_STATUS.FAILED,
          error:
            "Activa y guarda primero la configuración de embeddings en Ajustes.",
          finished: true,
        });
      }
      return { processed: 0, remaining: 0 };
    }

    const pending: PendingEmbeddingBatch = await ctx.runQuery(
      internal.aiMemory.listPendingEmbeddingChunks,
      { limit: VECTORIZE_BATCH_SIZE },
    );

    if (args.jobId) {
      const stillActive = await ctx.runMutation(
        internal.aiMemory.updateVectorJobStatus,
        {
          jobId: args.jobId,
          status: JOB_STATUS.RUNNING,
          total: pending.totalChunks,
          detail: `Vectorizando lote (${pending.totalPending} pendientes)…`,
        },
      );
      if (!stillActive) return { processed: 0, remaining: pending.totalPending };
    }

    if (pending.batch.length === 0) {
      if (args.jobId) {
        await ctx.runMutation(internal.aiMemory.updateVectorJobStatus, {
          jobId: args.jobId,
          status: JOB_STATUS.COMPLETED,
          processed: pending.totalChunks,
          total: pending.totalChunks,
          detail: "Todos los fragmentos ya tienen vector semántico.",
          finished: true,
        });
      }
      return { processed: 0, remaining: 0 };
    }

    try {
      const updates: Array<{
        id: Id<"aiKnowledgeChunks">;
        embedding: number[];
      }> = [];

      // Procesamos en mini-tandas de 5 para equilibrar velocidad y límites del endpoint.
      for (let i = 0; i < pending.batch.length; i += 5) {
        const slice = pending.batch.slice(i, i + 5);
        const vectors = await Promise.all(
          slice.map((item) =>
            fetchEmbeddingVector({
              baseUrl: config.embeddingBaseUrl,
              apiKey: config.embeddingApiKey || undefined,
              model: config.embeddingModel,
              input: item.text,
            }),
          ),
        );
        for (let j = 0; j < slice.length; j += 1) {
          const vec = vectors[j];
          if (vec.length !== AI_EMBEDDING_DIMENSIONS) {
            throw new Error(
              `El modelo devolvió ${vec.length} dimensiones y el índice espera ${AI_EMBEDDING_DIMENSIONS}.`,
            );
          }
          updates.push({ id: slice[j].id, embedding: vec });
        }
      }

      if (updates.length > 0) {
        await ctx.runMutation(internal.aiMemory.patchChunkEmbeddings, {
          updates,
        });
      }

      const processedSoFar = (args.alreadyProcessed ?? 0) + updates.length;
      const remaining = Math.max(0, pending.totalPending - updates.length);

      if (remaining > 0 && updates.length > 0) {
        if (args.jobId) {
          await ctx.runMutation(internal.aiMemory.updateVectorJobStatus, {
            jobId: args.jobId,
            status: JOB_STATUS.RUNNING,
            processed: pending.totalChunks - remaining,
            total: pending.totalChunks,
            detail: `${processedSoFar} vectorizados; quedan ${remaining} pendientes…`,
          });
        }
        await ctx.scheduler.runAfter(
          300,
          internal.aiMemory.runVectorizePendingJob,
          {
            jobId: args.jobId,
            alreadyProcessed: processedSoFar,
          },
        );
      } else if (args.jobId) {
        await ctx.runMutation(internal.aiMemory.updateVectorJobStatus, {
          jobId: args.jobId,
          status: JOB_STATUS.COMPLETED,
          processed: pending.totalChunks,
          total: pending.totalChunks,
          detail: `${processedSoFar} fragmentos vectorizados correctamente.`,
          finished: true,
        });
      }

      return { processed: updates.length, remaining };
    } catch (error) {
      if (args.jobId) {
        await ctx.runMutation(internal.aiMemory.updateVectorJobStatus, {
          jobId: args.jobId,
          status: JOB_STATUS.FAILED,
          error:
            error instanceof Error
              ? error.message
              : "Error al vectorizar los fragmentos.",
          finished: true,
        });
      }
      return { processed: 0, remaining: pending.totalPending };
    }
  },
});

type HybridChunkCandidate = {
  entityId: string;
  module: string;
  reference: string;
  title: string;
  compactText: string;
};

type SearchMemoryResult = {
  chunks: Array<{
    module: string;
    reference: string;
    title: string;
    compactText: string;
  }>;
  facts: string[];
};

/** Búsqueda híbrida: combina FTS + BM25 con similitud vectorial cuando embeddings está activo. */
export const searchMemoryHybrid = internalAction({
  args: {
    userId: v.id("users"),
    query: v.string(),
    allowedModules: v.array(v.string()),
    includeMailbox: v.boolean(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<SearchMemoryResult> => {
    const lexical = await ctx.runQuery(internal.aiMemory.searchMemory, args);
    const trimmedQuery = args.query.trim();
    if (!trimmedQuery) return lexical;

    const config = await ctx.runQuery(internal.aiSettings.resolved, {});
    if (!config.embeddingEnabled || !config.embeddingBaseUrl.trim()) {
      return lexical;
    }

    try {
      const queryVector = await fetchEmbeddingVector({
        baseUrl: config.embeddingBaseUrl,
        apiKey: config.embeddingApiKey || undefined,
        model: config.embeddingModel,
        input: trimmedQuery,
      });
      if (queryVector.length !== AI_EMBEDDING_DIMENSIONS) {
        return lexical;
      }

      const limit = Math.min(12, Math.max(1, args.limit ?? 8));
      const allowed = new Set(args.allowedModules as AiMemoryModule[]);

      const [sharedMatches, mailboxMatches] = await Promise.all([
        ctx.vectorSearch("aiKnowledgeChunks", "by_embedding", {
          vector: queryVector,
          limit: 20,
          filter: (q) => q.eq("scope", "shared"),
        }),
        args.includeMailbox
          ? ctx.vectorSearch("aiKnowledgeChunks", "by_embedding", {
              vector: queryVector,
              limit: 8,
              filter: (q) => q.eq("ownerUserId", args.userId),
            })
          : Promise.resolve([]),
      ]);

      const scoreById = new Map<Id<"aiKnowledgeChunks">, number>();
      for (const hit of [...sharedMatches, ...mailboxMatches]) {
        const prev = scoreById.get(hit._id) ?? -Infinity;
        if (hit._score > prev) scoreById.set(hit._id, hit._score);
      }

      if (scoreById.size === 0) return lexical;

      const docs: Array<Doc<"aiKnowledgeChunks">> = await ctx.runQuery(
        internal.aiMemory.getChunksByIds,
        {
          ids: [...scoreById.keys()],
        },
      );

      const vectorHits: HybridChunkCandidate[] = docs
        .filter(
          (doc) =>
            (doc.scope === "shared" && allowed.has(doc.module)) ||
            (args.includeMailbox &&
              doc.scope === "mailbox" &&
              doc.ownerUserId === args.userId),
        )
        .sort(
          (a, b) =>
            (scoreById.get(b._id) ?? 0) - (scoreById.get(a._id) ?? 0),
        )
        .map((doc) => ({
          entityId: `${doc.module}:${doc.reference}`,
          module: doc.module,
          reference: doc.reference,
          title: doc.title,
          compactText: doc.compactText,
        }));

      if (vectorHits.length === 0) return lexical;

      const lexicalWithId: HybridChunkCandidate[] = lexical.chunks.map((c) => ({
        entityId: `${c.module}:${c.reference}`,
        ...c,
      }));

      const fused = reciprocalRankFusion<HybridChunkCandidate>(
        [vectorHits, lexicalWithId],
        limit,
      );
      return {
        chunks: fused.map((c) => ({
          module: c.module,
          reference: c.reference,
          title: c.title,
          compactText: c.compactText,
        })),
        facts: lexical.facts,
      };
    } catch {
      return lexical;
    }
  },
});

export const listFacts = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx, "consultar hechos de memoria de la IA");
    const facts = await ctx.db.query("aiMemoryFacts").collect();
    return facts.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const saveFact = mutation({
  args: {
    id: v.optional(v.id("aiMemoryFacts")),
    title: v.string(),
    fact: v.string(),
    module: v.string(),
    sourceRef: v.optional(v.string()),
    active: v.boolean(),
  },
  handler: async (ctx, args): Promise<Id<"aiMemoryFacts">> => {
    const admin = await requireAdmin(ctx, "guardar hechos de memoria de la IA");
    const title = args.title.trim();
    const fact = args.fact.trim();
    if (!title || !fact) {
      throw new ConvexError("El título y el contenido del hecho son obligatorios.");
    }
    if (args.id) {
      await ctx.db.patch(args.id, {
        title,
        fact,
        module: args.module,
        sourceRef: args.sourceRef?.trim() || undefined,
        active: args.active,
      });
      return args.id;
    }
    return await ctx.db.insert("aiMemoryFacts", {
      title,
      fact,
      module: args.module,
      sourceRef: args.sourceRef?.trim() || undefined,
      active: args.active,
      createdBy: admin._id,
      createdAt: Date.now(),
    });
  },
});

async function scheduleVectorizeIfEnabled(ctx: MutationCtx): Promise<void> {
  const aiCfg = await ctx.db
    .query("aiSettings")
    .withIndex("by_key", (q) => q.eq("key", "default"))
    .unique();
  if (aiCfg?.embeddingEnabled && aiCfg.embeddingBaseUrl?.trim()) {
    await ctx.scheduler.runAfter(0, internal.aiMemory.runVectorizePendingJob, {});
  }
}

export type SyncableWorkshopModule =
  | "incidents"
  | "equipment"
  | "parts"
  | "manuals"
  | "requests"
  | "purchasing"
  | "movements";

/** Programa en segundo plano la actualización incremental de un registro en la memoria IA. */
export async function scheduleWorkshopMemorySync(
  ctx: MutationCtx,
  module: SyncableWorkshopModule,
  entityId: string,
): Promise<void> {
  await ctx.scheduler.runAfter(0, internal.aiMemory.syncWorkshopEntity, {
    module,
    entityId,
  });
}

async function buildWorkshopDraft(
  ctx: MutationCtx,
  module: SyncableWorkshopModule,
  entityId: string,
): Promise<MemoryChunkDraft | null> {
  switch (module) {
    case "incidents": {
      const inc = await ctx.db.get(entityId as Id<"incidents">);
      if (!inc || inc.deletedAt !== undefined || inc.archivedAt !== undefined) {
        return null;
      }
      return formatIncidentChunk({
        id: inc._id,
        reference: inc.reference,
        status: inc.status,
        severity: inc.severity,
        equipmentKind: inc.equipmentKind,
        model: inc.model,
        serialNumber: inc.serialNumber,
        description: inc.description,
      });
    }
    case "equipment": {
      const eq = await ctx.db.get(entityId as Id<"equipment">);
      if (!eq) return null;
      return formatEquipmentChunk({
        id: eq._id,
        code: eq.code ?? eq._id,
        name: eq.name,
        brand: eq.brand,
        model: eq.model,
        serialNumber: eq.serialNumber,
        location: eq.location,
        decommissionDate: eq.decommissionDate,
      });
    }
    case "parts": {
      const part = await ctx.db.get(entityId as Id<"spareParts">);
      if (!part) return null;
      return formatPartChunk({
        id: part._id,
        code: part.code,
        name: part.name,
        category: part.category,
        stock: part.stock,
        minStock: part.minStock,
        unit: part.unit,
        location: part.location,
        supplier: part.supplier,
        partNumber: part.partNumber,
      });
    }
    case "manuals": {
      const manual = await ctx.db.get(entityId as Id<"manuals">);
      if (!manual) return null;
      return {
        scope: "shared",
        module: "manuals",
        entityId: manual._id,
        reference: manual._id,
        title: manual.title,
        compactText: `[Manual | ${manual.type}] ${manual.title}${manual.brand ? ` · ${manual.brand}` : ""}${manual.model ? ` ${manual.model}` : ""}`,
        tags: [manual.type, manual.brand ?? ""].filter(Boolean),
      };
    }
    case "requests": {
      const req = await ctx.db.get(entityId as Id<"partRequests">);
      if (!req || req.deletedAt !== undefined || req.archivedAt !== undefined) {
        return null;
      }
      return formatRequestChunk({
        id: req._id,
        reference: req.reference,
        status: req.status,
        priority: req.priority,
        requesterName: req.requesterName,
        equipment: req.equipment,
        linesSummary: req.lines.map((l) => `${l.quantity}x ${l.name}`).join(", "),
      });
    }
    case "purchasing": {
      const po = await ctx.db.get(entityId as Id<"purchaseOrders">);
      if (!po) return null;
      return formatPurchaseOrderChunk({
        id: po._id,
        reference: po.reference,
        status: po.status,
        supplier: po.supplier,
        linesSummary: po.lines.map((l) => `${l.quantity}x ${l.name}`).join(", "),
      });
    }
    case "movements": {
      const stockMov = await ctx.db.get(entityId as Id<"stockMovements">);
      if (stockMov) {
        return formatStockMovementChunk({
          id: stockMov._id,
          partCode: stockMov.partCode,
          partName: stockMov.partName,
          kind: stockMov.kind,
          delta: stockMov.delta,
          actorName: stockMov.actorName,
          reason: stockMov.reason,
        });
      }
      const eqMov = await ctx.db.get(entityId as Id<"equipmentMovements">);
      if (eqMov) {
        return formatEquipmentMovementChunk({
          id: eqMov._id,
          equipmentCode: eqMov.equipmentCode,
          equipmentName: eqMov.equipmentName,
          kind: eqMov.kind,
          fromLocation: eqMov.fromLocation,
          toLocation: eqMov.toLocation,
          actorName: eqMov.actorName,
          note: eqMov.note,
        });
      }
      return null;
    }
  }
}

export const syncWorkshopEntity = internalMutation({
  args: {
    module: v.union(
      v.literal("incidents"),
      v.literal("equipment"),
      v.literal("parts"),
      v.literal("manuals"),
      v.literal("requests"),
      v.literal("purchasing"),
      v.literal("movements"),
    ),
    entityId: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("aiKnowledgeChunks")
      .withIndex("by_entity", (q) =>
        q.eq("module", args.module).eq("entityId", args.entityId),
      )
      .first();

    const draft = await buildWorkshopDraft(ctx, args.module, args.entityId);
    if (!draft) {
      if (existing) {
        await ctx.db.delete(existing._id);
      }
      return { action: existing ? "deleted" : "noop" };
    }

    const now = Date.now();
    if (!existing) {
      await ctx.db.insert("aiKnowledgeChunks", {
        ...draft,
        updatedAt: now,
      });
      await scheduleVectorizeIfEnabled(ctx);
      return { action: "inserted" };
    }

    const sameTags =
      existing.tags.length === draft.tags.length &&
      existing.tags.every((t, i) => t === draft.tags[i]);
    if (
      existing.reference === draft.reference &&
      existing.title === draft.title &&
      existing.compactText === draft.compactText &&
      sameTags
    ) {
      return { action: "noop" };
    }

    const textChanged = existing.compactText !== draft.compactText;
    await ctx.db.patch(existing._id, {
      ...draft,
      updatedAt: now,
      ...(textChanged ? { embedding: undefined } : {}),
    });
    if (textChanged || existing.embedding === undefined) {
      await scheduleVectorizeIfEnabled(ctx);
    }
    return { action: "updated" };
  },
});

export const syncMailboxUser = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const indexed = await executeMailboxRebuild(ctx, args.userId);
    await scheduleVectorizeIfEnabled(ctx);
    return { indexed };
  },
});

export const runAutoSyncCron = internalMutation({
  args: {},
  handler: async (ctx) => {
    const workshop = await executeWorkshopRebuild(ctx);
    const accounts = await ctx.db.query("mailAccounts").collect();
    const seenUsers = new Set<Id<"users">>();
    let mailbox = 0;
    for (const acc of accounts) {
      if (!acc.enabled || seenUsers.has(acc.userId)) continue;
      seenUsers.add(acc.userId);
      mailbox += await executeMailboxRebuild(ctx, acc.userId);
    }
    await scheduleVectorizeIfEnabled(ctx);
    return { workshop, mailbox };
  },
});

export const deleteFact = mutation({
  args: { id: v.id("aiMemoryFacts") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, "eliminar hechos de memoria de la IA");
    await ctx.db.delete(args.id);
  },
});
