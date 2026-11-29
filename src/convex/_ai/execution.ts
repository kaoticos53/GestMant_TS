import { ConvexError } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";

export type TrackedAiTask =
  | "workshop_chat"
  | "incident_qa"
  | "label_scanner"
  | "mail_triage";

export interface AiTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  durationMs: number;
}

/**
 * Verifica el límite por hora del usuario y el presupuesto mensual global de
 * tokens antes de lanzar una petición a DeepSeek.
 */
export async function admitAiExecution(
  ctx: ActionCtx,
  {
    userId,
    rateLimitPerHour,
    monthlyTokenBudget,
  }: {
    userId: Id<"users">;
    rateLimitPerHour: number;
    monthlyTokenBudget: number;
  },
): Promise<void> {
  await ctx.runMutation(internal.ai.admitUserUsage, {
    userId,
    limit: rateLimitPerHour,
  });
  if (monthlyTokenBudget > 0) {
    const budgetCheck = await ctx.runQuery(internal.ai.checkMonthlyBudget, {
      budget: monthlyTokenBudget,
    });
    if (!budgetCheck.allowed) {
      throw new ConvexError(
        "Se ha alcanzado el presupuesto mensual de tokens de IA configurado por administración.",
      );
    }
  }
}

/**
 * Ejecuta una llamada al proveedor de IA y registra el consumo (o el error)
 * en la tabla de auditoría de uso de IA.
 */
export async function runTrackedAiCall<T extends { usage: AiTokenUsage }>(
  ctx: ActionCtx,
  {
    userId,
    userName,
    task,
    model,
    run,
  }: {
    userId?: Id<"users">;
    userName: string;
    task: TrackedAiTask;
    model: string;
    run: () => Promise<T>;
  },
): Promise<T> {
  try {
    const result = await run();
    await ctx.runMutation(internal.ai.recordAiUsage, {
      userId,
      userName,
      task,
      model,
      ...result.usage,
      ok: true,
    });
    return result;
  } catch (error) {
    await ctx.runMutation(internal.ai.recordAiUsage, {
      userId,
      userName,
      task,
      model,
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
}
