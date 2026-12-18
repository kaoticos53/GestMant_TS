import type {
  AiConfidence,
  AiProposedAction,
  CatalogModelHint,
  EquipmentLabelExtraction,
  IncidentQaAnswer,
  ParcelLabelExtraction,
  WorkshopQaAnswer,
} from "./types";

const LABEL_PREFIX_RE =
  /^(?:model(?:\s*name|\s*no\.?)?|ref|serial(?:\s*no\.?)?|s\/n|sn)\s*(?:\([^)]*\))?\s*[:#-]?\s*/i;

function stripFieldNoise(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value
    .replace(/\s+/g, " ")
    .trim()
    .replace(LABEL_PREFIX_RE, "")
    .trim();
  return cleaned === "" ? undefined : cleaned;
}

function cleanStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.replace(/\s+/g, " ").trim();
    if (trimmed === "" || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1]!.trim() : trimmed;
  try {
    const parsed: unknown = JSON.parse(candidate);
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback si el modelo antepuso texto antes del JSON.
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        const sliced: unknown = JSON.parse(candidate.slice(start, end + 1));
        if (
          sliced !== null &&
          typeof sliced === "object" &&
          !Array.isArray(sliced)
        ) {
          return sliced as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isConfidence(value: unknown): value is AiConfidence {
  return value === "high" || value === "medium" || value === "low";
}

/** Valida y normaliza la respuesta JSON de extracción de etiqueta. */
export function parseEquipmentLabelResponse(
  raw: string,
): { ok: true; value: EquipmentLabelExtraction } | { ok: false; error: string } {
  const obj = extractJsonObject(raw);
  if (obj === null) {
    return {
      ok: false,
      error: "La respuesta de DeepSeek no devolvió un JSON válido.",
    };
  }

  if (obj.confidence !== undefined && !isConfidence(obj.confidence)) {
    return {
      ok: false,
      error: "El nivel de confianza devuelto por la IA no es válido.",
    };
  }

  const brand = stripFieldNoise(obj.brand);
  const model = stripFieldNoise(obj.model);
  const serialNumber = stripFieldNoise(obj.serialNumber);
  const equipmentKind = stripFieldNoise(obj.equipmentKind);
  const evidence =
    typeof obj.evidence === "string" && obj.evidence.trim() !== ""
      ? obj.evidence.trim()
      : undefined;

  const alternatives = cleanStringArray(obj.alternatives).filter(
    (alt) => alt.toLowerCase() !== (model ?? "").toLowerCase(),
  );
  const technicalDetails = cleanStringArray(obj.technicalDetails);
  const warnings = cleanStringArray(obj.warnings);

  const confidence: AiConfidence = isConfidence(obj.confidence)
    ? obj.confidence
    : model && serialNumber
      ? "medium"
      : "low";

  return {
    ok: true,
    value: {
      ...(brand !== undefined ? { brand } : {}),
      ...(model !== undefined ? { model } : {}),
      ...(serialNumber !== undefined ? { serialNumber } : {}),
      ...(equipmentKind !== undefined ? { equipmentKind } : {}),
      ...(technicalDetails.length > 0 ? { technicalDetails } : {}),
      confidence,
      ...(evidence !== undefined ? { evidence } : {}),
      alternatives,
      warnings,
    },
  };
}

/**
 * Formatea el tipo de equipo y los datos técnicos variados extraídos de una
 * etiqueta para rellenar el campo de descripción del equipo.
 */
export function formatLabelDescription(source: {
  equipmentKind?: string;
  technicalDetails?: readonly string[];
}): string | undefined {
  const lines: string[] = [];
  const kind = source.equipmentKind?.trim();
  if (kind) {
    lines.push(`Tipo de equipo: ${kind}`);
  }
  for (const detail of source.technicalDetails ?? []) {
    const trimmed = detail.trim();
    if (trimmed) {
      lines.push(`- ${trimmed}`);
    }
  }
  return lines.length > 0 ? lines.join("\n") : undefined;
}

/** Busca coincidencia normalizada entre el modelo extraído/alternativas y el catálogo del taller. */
export function matchCatalogEquipmentModel(
  extracted: { model?: string; alternatives: readonly string[] },
  catalog: readonly CatalogModelHint[],
): CatalogModelHint | undefined {
  const candidates = [extracted.model, ...extracted.alternatives]
    .filter((v): v is string => Boolean(v && v.trim() !== ""))
    .map((v) => v.trim().toLowerCase());

  if (candidates.length === 0) return undefined;

  for (const candidate of candidates) {
    const match = catalog.find(
      (item) => item.model.trim().toLowerCase() === candidate,
    );
    if (match) return match;
  }
  return undefined;
}

function parseProposedLines(rawLines: unknown): Array<{
  code?: string;
  name: string;
  quantity: number;
}> {
  if (!Array.isArray(rawLines)) return [];
  const lines: Array<{ code?: string; name: string; quantity: number }> = [];
  for (const item of rawLines.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name.trim() : "";
    const quantity =
      typeof row.quantity === "number" && Number.isFinite(row.quantity)
        ? Math.max(1, Math.round(row.quantity))
        : 1;
    if (!name) continue;
    const code =
      typeof row.code === "string" && row.code.trim() !== ""
        ? row.code.trim()
        : undefined;
    lines.push({ ...(code ? { code } : {}), name, quantity });
  }
  return lines;
}

function parseProposedAction(raw: unknown): AiProposedAction | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;

  if (obj.kind === "create_incident") {
    const description =
      typeof obj.description === "string" ? obj.description.trim() : "";
    if (!description) return undefined;
    const prio =
      obj.priority === "low" ||
      obj.priority === "medium" ||
      obj.priority === "high" ||
      obj.priority === "urgent"
        ? obj.priority
        : "medium";
    return {
      kind: "create_incident",
      title:
        typeof obj.title === "string" && obj.title.trim() !== ""
          ? obj.title.trim()
          : "Nueva incidencia propuesta",
      ...(typeof obj.equipmentKind === "string" && obj.equipmentKind.trim() !== ""
        ? { equipmentKind: obj.equipmentKind.trim() }
        : {}),
      ...(typeof obj.model === "string" && obj.model.trim() !== ""
        ? { model: obj.model.trim() }
        : {}),
      ...(typeof obj.serialNumber === "string" && obj.serialNumber.trim() !== ""
        ? { serialNumber: obj.serialNumber.trim() }
        : {}),
      ...(typeof obj.location === "string" && obj.location.trim() !== ""
        ? { location: obj.location.trim() }
        : {}),
      priority: prio,
      description,
    };
  }

  if (obj.kind === "create_purchase_order") {
    const supplier =
      typeof obj.supplier === "string" ? obj.supplier.trim() : "";
    const lines = parseProposedLines(obj.lines);
    if (!supplier || lines.length === 0) return undefined;
    return {
      kind: "create_purchase_order",
      title:
        typeof obj.title === "string" && obj.title.trim() !== ""
          ? obj.title.trim()
          : `Orden de compra propuesta (${supplier})`,
      supplier,
      ...(typeof obj.notes === "string" && obj.notes.trim() !== ""
        ? { notes: obj.notes.trim() }
        : {}),
      lines,
    };
  }

  if (obj.kind !== "create_part_request") return undefined;
  const title =
    typeof obj.title === "string" && obj.title.trim() !== ""
      ? obj.title.trim()
      : "Petición de repuesto propuesta";
  const lines = parseProposedLines(obj.lines);
  if (lines.length === 0) return undefined;
  return {
    kind: "create_part_request",
    title,
    ...(typeof obj.equipment === "string" && obj.equipment.trim() !== ""
      ? { equipment: obj.equipment.trim() }
      : {}),
    priority: obj.priority === "urgent" ? "urgent" : "normal",
    ...(typeof obj.notes === "string" && obj.notes.trim() !== ""
      ? { notes: obj.notes.trim() }
      : {}),
    lines,
  };
}

function parseCitedQaResponse(
  raw: string,
  validReferences: ReadonlySet<string>,
  invalidMessage: string,
): { ok: true; value: WorkshopQaAnswer } | { ok: false; error: string } {
  const obj = extractJsonObject(raw);
  if (obj === null || typeof obj.answer !== "string") {
    return {
      ok: false,
      error: invalidMessage,
    };
  }
  const answer = obj.answer.trim();
  if (answer === "") {
    return { ok: false, error: "El asistente devolvió una respuesta vacía." };
  }
  const citedReferences = cleanStringArray(obj.citedReferences).filter((ref) =>
    validReferences.has(ref),
  );
  const proposedAction = parseProposedAction(obj.proposedAction);
  return {
    ok: true,
    value: {
      answer,
      citedReferences,
      ...(proposedAction ? { proposedAction } : {}),
    },
  };
}

/** Valida la respuesta del asistente de incidencias filtrando referencias existentes. */
export function parseIncidentQaResponse(
  raw: string,
  validReferences: ReadonlySet<string>,
): { ok: true; value: IncidentQaAnswer } | { ok: false; error: string } {
  return parseCitedQaResponse(
    raw,
    validReferences,
    "No se pudo interpretar la respuesta del asistente de incidencias.",
  );
}

function extractMentionedReferences(
  text: string,
  validReferences: ReadonlySet<string>,
): string[] {
  const found: string[] = [];
  for (const ref of validReferences) {
    if (ref.length >= 3 && text.includes(ref)) {
      found.push(ref);
    }
  }
  return found;
}

/** Valida la respuesta del asistente integral del taller filtrando referencias reales. */
export function parseWorkshopQaResponse(
  raw: string,
  validReferences: ReadonlySet<string>,
): { ok: true; value: WorkshopQaAnswer } | { ok: false; error: string } {
  const jsonAttempt = parseCitedQaResponse(
    raw,
    validReferences,
    "No se pudo interpretar la respuesta del asistente del taller.",
  );
  if (jsonAttempt.ok) {
    return jsonAttempt;
  }

  // Tras usar Tool Calling algunos modelos responden en Markdown plano en lugar de JSON.
  const plain = raw.trim();
  if (plain !== "") {
    return {
      ok: true,
      value: {
        answer: plain,
        citedReferences: extractMentionedReferences(plain, validReferences),
      },
    };
  }

  return jsonAttempt;
}

/** Valida y normaliza la respuesta JSON del escáner de etiquetas de paquetería. */
export function parseParcelLabelResponse(
  raw: string,
): { ok: true; value: ParcelLabelExtraction } | { ok: false; error: string } {
  const obj = extractJsonObject(raw);
  if (obj === null) {
    return {
      ok: false,
      error: "La respuesta de la IA no devolvió un JSON válido.",
    };
  }
  const cleanStr = (v: unknown): string | undefined =>
    typeof v === "string" && v.replace(/\s+/g, " ").trim() !== ""
      ? v.replace(/\s+/g, " ").trim()
      : undefined;

  const rawCount =
    typeof obj.packagesCount === "number" &&
    Number.isFinite(obj.packagesCount) &&
    obj.packagesCount > 0
      ? Math.round(obj.packagesCount)
      : undefined;

  return {
    ok: true,
    value: {
      carrier: cleanStr(obj.carrier),
      trackingNumber: cleanStr(obj.trackingNumber),
      sender: cleanStr(obj.sender),
      recipient: cleanStr(obj.recipient),
      packagesCount: rawCount,
      notes: cleanStr(obj.notes),
      confidence: isConfidence(obj.confidence) ? obj.confidence : "medium",
    },
  };
}
