interface GroqModel {
  id: string;
  object: string;
  created: number;
  owned_by: string;
  active: boolean;
  context_window: number;
  max_completion_tokens: number;
}

interface GroqModelsResponse {
  object: string;
  data: GroqModel[];
}

export interface AIModel {
  id: string;
  name: string;
  description: string;
  provider: "groq";
  contextWindow: number;
  maxTokens: number;
  isDefault?: boolean;
  isFast?: boolean;
}

interface ModelCache {
  models: AIModel[];
  timestamp: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10000;

const EXCLUDED_MODEL_PATTERNS = [
  /whisper/i,
  /guard/i,
  /prompt-guard/i,
  /orpheus/i,
  /allam/i,
  /safeguard/i,
];

const MODEL_DISPLAY_NAMES: Record<string, { name: string; description: string; isFast?: boolean }> = {
  "llama-3.3-70b-versatile": {
    name: "Llama 3.3 70B",
    description: "High quality, best for creative suggestions",
  },
  "llama-3.1-8b-instant": {
    name: "Llama 3.1 8B Instant",
    description: "Fast and reliable",
    isFast: true,
  },
  "meta-llama/llama-4-maverick-17b-128e-instruct": {
    name: "Llama 4 Maverick 17B",
    description: "Latest Llama 4 model, great balance",
  },
  "meta-llama/llama-4-scout-17b-16e-instruct": {
    name: "Llama 4 Scout 17B",
    description: "Efficient Llama 4 variant",
  },
  "qwen/qwen3-32b": {
    name: "Qwen 3 32B",
    description: "Alibaba's powerful model",
  },
  "moonshotai/kimi-k2-instruct": {
    name: "Kimi K2",
    description: "Moonshot AI's latest model",
  },
};

const DEFAULT_MODEL_ID = "llama-3.1-8b-instant";

let modelCache: ModelCache | null = null;

function isTextModel(model: GroqModel): boolean {
  if (!model.active) return false;
  
  for (const pattern of EXCLUDED_MODEL_PATTERNS) {
    if (pattern.test(model.id)) return false;
  }
  
  if (model.max_completion_tokens < 1000) return false;
  
  return true;
}

function transformModel(model: GroqModel): AIModel {
  const displayInfo = MODEL_DISPLAY_NAMES[model.id];
  
  return {
    id: model.id,
    name: displayInfo?.name || formatModelName(model.id),
    description: displayInfo?.description || `${model.owned_by} model`,
    provider: "groq",
    contextWindow: model.context_window,
    maxTokens: model.max_completion_tokens,
    isDefault: model.id === DEFAULT_MODEL_ID,
    isFast: displayInfo?.isFast || false,
  };
}

function formatModelName(id: string): string {
  return id
    .replace(/^(meta-llama|moonshotai|qwen|openai|canopylabs|groq)\//, "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

async function fetchModelsFromGroq(apiKey: string | undefined): Promise<AIModel[]> {
  if (!apiKey) {
    console.warn("GROQ_API_KEY not set, using fallback models");
    return getFallbackModels();
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      console.error("Failed to fetch Groq models:", response.status);
      return getFallbackModels();
    }

    const data = (await response.json()) as GroqModelsResponse;
    
    const textModels = data.data
      .filter(isTextModel)
      .map(transformModel)
      .sort((a, b) => {
        if (a.isDefault) return -1;
        if (b.isDefault) return 1;
        if (a.isFast && !b.isFast) return -1;
        if (!a.isFast && b.isFast) return 1;
        return a.name.localeCompare(b.name);
      });

    return textModels;
  } catch (error) {
    clearTimeout(timeoutId);
    console.error("Error fetching Groq models:", error);
    return getFallbackModels();
  }
}

function getFallbackModels(): AIModel[] {
  return [
    {
      id: "llama-3.1-8b-instant",
      name: "Llama 3.1 8B Instant",
      description: "Fast and reliable",
      provider: "groq",
      contextWindow: 131072,
      maxTokens: 131072,
      isDefault: true,
      isFast: true,
    },
    {
      id: "llama-3.3-70b-versatile",
      name: "Llama 3.3 70B",
      description: "High quality, best for creative suggestions",
      provider: "groq",
      contextWindow: 131072,
      maxTokens: 32768,
    },
  ];
}

export async function getAvailableModels(apiKey: string | undefined): Promise<AIModel[]> {
  if (modelCache && Date.now() - modelCache.timestamp < CACHE_TTL_MS) {
    return modelCache.models;
  }

  const models = await fetchModelsFromGroq(apiKey);
  
  modelCache = {
    models,
    timestamp: Date.now(),
  };

  return models;
}

export async function getDefaultModel(apiKey: string | undefined): Promise<AIModel> {
  const models = await getAvailableModels(apiKey);
  return models.find((m) => m.isDefault) || models[0] || getFallbackModels()[0];
}

// Rotation order for auto-rotation: the preferred model first (or the live
// default when nothing is picked / the pick is retired), then every other
// live model in catalog order. Groq's free limits are per model, so
// spilling across all three triples the daily room.
export async function getModelRotationOrder(
  preferredId: string | undefined,
  apiKey: string | undefined,
): Promise<string[]> {
  const models = await getAvailableModels(apiKey);
  const ids = models.map((m) => m.id);
  if (ids.length === 0) return [getFallbackModels()[0].id];
  const first = await resolveModelId(preferredId, apiKey);
  return [first, ...ids.filter((id) => id !== first)];
}

export async function resolveModelId(requestedId: string | undefined, apiKey: string | undefined): Promise<string> {
  if (!requestedId) {
    const defaultModel = await getDefaultModel(apiKey);
    return defaultModel.id;
  }

  const models = await getAvailableModels(apiKey);
  const found = models.find((m) => m.id === requestedId);

  if (found) {
    return found.id;
  }

  // The stored model is gone — Groq retires models, and the old default
  // (llama-3.1-8b-instant) has already vanished from the live catalog.
  // Fall back to whatever is live now, never to a hardcoded id that may
  // itself be retired (the old fallback pointed at the same dead model).
  const defaultModel = await getDefaultModel(apiKey);
  console.warn(`Model ${requestedId} not available, falling back to ${defaultModel.id}`);
  return defaultModel.id;
}

export function clearModelCache(): void {
  modelCache = null;
}
