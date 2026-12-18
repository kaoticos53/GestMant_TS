/**
 * Contratos puros del sistema de IA (DeepSeek Visión + Chat) del taller.
 */

export type AiConfidence = "high" | "medium" | "low";

export type AiKeySource = "guardada" | "entorno" | "ninguna";

export type AiTaskId =
  | "label_scanner"
  | "incident_qa"
  | "workshop_chat"
  | "mail_triage";

export type AiToolModule =
  | "equipment"
  | "incidents"
  | "requests"
  | "purchasing"
  | "parts"
  | "manuals";

export interface AiTaskParamConfig {
  temperature: number;
  maxTokens: number;
  customPrompt?: string;
}

export interface AiTasksEnabledConfig {
  labelScanner: boolean;
  incidentQa: boolean;
  workshopChat: boolean;
  mailTriage?: boolean;
}

export interface AiVariableDefinition {
  key: string;
  label: string;
  description: string;
  scope: "prompt" | "chat" | "ambos";
  example: string;
}

export interface AiToolDefinition {
  type: "function";
  module: AiToolModule | "core";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<
        string,
        {
          type: string;
          description: string;
          enum?: string[];
        }
      >;
      required?: string[];
    };
  };
}

export interface AiToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export interface AiSettingsPublicView {
  enabled: boolean;
  baseUrl: string;
  visionModel: string;
  chatModel: string;
  hasKey: boolean;
  keyHint: string;
  keySource: AiKeySource;
  envConfigured: boolean;
  updatedAt: number | null;
  updatedBy: string | null;
  lastTestAt: number | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  tasks?: AiTasksEnabledConfig;
  rateLimitPerHour?: number;
  monthlyTokenBudget?: number;
  allowedRoles?: string[];
  enabledModules?: AiToolModule[];
  taskParams?: Record<AiTaskId, AiTaskParamConfig>;
  embeddingEnabled?: boolean;
  embeddingBaseUrl?: string;
  embeddingModel?: string;
  hasEmbeddingKey?: boolean;
  embeddingKeyHint?: string;
  embeddingEnvConfigured?: boolean;
  lastEmbeddingTestAt?: number | null;
  lastEmbeddingTestOk?: boolean | null;
  lastEmbeddingTestError?: string | null;
}

export interface CatalogModelHint {
  model: string;
  brand?: string;
  equipmentKind?: string;
}

export interface ExistingEquipmentHint {
  id: string;
  code?: string;
  name: string;
  model: string;
}

export interface EquipmentLabelExtraction {
  brand?: string;
  model?: string;
  serialNumber?: string;
  equipmentKind?: string;
  technicalDetails?: string[];
  confidence: AiConfidence;
  evidence?: string;
  alternatives: string[];
  warnings: string[];
  catalogMatch?: CatalogModelHint;
  existingEquipment?: ExistingEquipmentHint;
}

export interface IncidentContextItem {
  reference: string;
  status: string;
  equipmentKind?: string;
  brand?: string;
  model?: string;
  serialNumber?: string;
  description: string;
  reportedAt: number;
  resolutionNote?: string;
}

export interface IncidentQaAnswer {
  answer: string;
  citedReferences: string[];
}

export interface WorkshopChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface WorkshopContextSnapshot {
  counts: {
    equipment: number;
    incidents: number;
    openIncidents: number;
    spareParts: number;
    lowStockParts: number;
    partRequests: number;
    purchaseOrders: number;
  };
  equipment: Array<{
    code?: string;
    name: string;
    brand?: string;
    model: string;
    serialNumber?: string;
    location?: string;
    decommissioned?: boolean;
  }>;
  incidents: IncidentContextItem[];
  spareParts: Array<{
    code: string;
    name: string;
    category: string;
    stock: number;
    minStock: number;
    unit: string;
    location?: string;
  }>;
  partRequests: Array<{
    reference: string;
    status: string;
    priority: string;
    requesterName: string;
    equipment?: string;
    summary: string;
  }>;
  purchaseOrders: Array<{
    reference: string;
    status: string;
    supplier: string;
    orderedAt: number;
    itemsCount: number;
  }>;
}

export interface AiDebugToolTrace {
  name: string;
  arguments: string;
  resultPreview: string;
}

export interface AiDebugTraceEntry {
  round: number;
  endpoint: string;
  model: string;
  temperature: number;
  maxTokens: number;
  toolNames: string[];
  messages: AiChatMessage[];
  responseStatus: number;
  finishReason: string | null;
  rawContent: string;
  reasoningContent?: string;
  toolCalls?: AiDebugToolTrace[];
  durationMs: number;
}

export type AiResultKind =
  | "incidents"
  | "equipment"
  | "parts"
  | "requests"
  | "purchasing"
  | "manuals";

export interface AiResultTable {
  kind: AiResultKind;
  title: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<{
    id?: string;
    ref?: string;
    cells: Record<string, string>;
  }>;
}

export type AiProposedAction =
  | {
    kind: "create_part_request";
    title: string;
    equipment?: string;
    priority?: "normal" | "urgent";
    notes?: string;
    lines: Array<{
      code?: string;
      name: string;
      quantity: number;
    }>;
  }
  | {
    kind: "create_incident";
    title: string;
    equipmentKind?: string;
    model?: string;
    serialNumber?: string;
    location?: string;
    priority?: "low" | "medium" | "high" | "urgent";
    description: string;
  }
  | {
    kind: "create_purchase_order";
    title: string;
    supplier: string;
    notes?: string;
    lines: Array<{
      code?: string;
      name: string;
      quantity: number;
    }>;
  };

export interface WorkshopQaAnswer {
  answer: string;
  citedReferences: string[];
  usedTools?: string[];
  tables?: AiResultTable[];
  debugTrace?: AiDebugTraceEntry[];
  proposedAction?: AiProposedAction;
}

export type AiMessageContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface AiChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | AiMessageContentPart[] | null;
  tool_calls?: AiToolCall[];
  tool_call_id?: string;
}

export interface ParcelLabelExtraction {
  carrier?: string;
  trackingNumber?: string;
  sender?: string;
  recipient?: string;
  packagesCount?: number;
  notes?: string;
  confidence: AiConfidence;
}
