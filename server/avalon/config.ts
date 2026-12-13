import { listLLMModels } from "../_core/llm";

export type ModelRole = "agent" | "router" | "verifier" | "title";
export type Effort = "none" | "minimal" | "low" | "medium" | "high";

/**
 * Defaults verified against the live catalog during the build. They can be overridden
 * per deployment without a code change.
 */
const DEFAULTS: Record<ModelRole, string> = {
  agent: "gpt-5.5",
  router: "gpt-5-mini",
  verifier: "claude-sonnet-4-6",
  title: "gemini-3.5-flash-lite",
};

const FALLBACKS: Record<ModelRole, string[]> = {
  agent: ["gpt-5.5", "claude-sonnet-4-6", "gemini-3.1-pro-preview", "gpt-5"],
  router: ["gpt-5-mini", "gemini-3.5-flash-lite", "claude-haiku-4-5"],
  verifier: ["claude-sonnet-4-6", "gpt-5.5", "gemini-3.1-pro-preview"],
  title: ["gemini-3.5-flash-lite", "gpt-5-mini", "claude-haiku-4-5"],
};

const ENV_KEYS: Record<ModelRole, string> = {
  agent: "AVALON_MODEL_AGENT",
  router: "AVALON_MODEL_ROUTER",
  verifier: "AVALON_MODEL_VERIFIER",
  title: "AVALON_MODEL_TITLE",
};

export const LIMITS = {
  /** Tool-call steps before Avalon is asked to answer with what it has. */
  maxSteps: { instant: 4, extended: 16 } as const,
  /** Hard ceiling for one run, from first token to delivery. */
  runTimeoutMs: 6 * 60 * 1000,
  /** Wall clock for one Python execution. */
  pythonTimeoutMs: 20_000,
  /** Visible answer budget per model call (the proxy caps output at 4096). */
  agentMaxTokens: 4096,
  verifierMaxTokens: 1600,
  routerMaxTokens: 1200,
  titleMaxTokens: 80,
  /** Conversation history turns sent back to the model. */
  historyMessages: 16,
  /** Source registry ceiling per answer. */
  maxSources: 14,
  /** Deliverables per answer. */
  maxFiles: 6,
  maxFileBytes: 512 * 1024,
  maxPageChars: 12_000,
  maxSearchResults: 8,
} as const;

export type Family = "gpt" | "claude" | "gemini" | "other";

export function modelFamily(model: string): Family {
  const id = model.toLowerCase();
  if (id.startsWith("gpt") || id.startsWith("o1") || id.startsWith("o3") || id.startsWith("o4")) {
    return "gpt";
  }
  if (id.startsWith("claude")) return "claude";
  if (id.startsWith("gemini")) return "gemini";
  return "other";
}

/**
 * Provider-specific request fields. GPT needs max_completion_tokens so reasoning does not
 * eat the visible answer; Claude and Gemini take max_tokens. Only GPT accepts reasoning.effort
 * across the current catalog families.
 */
export function samplingParams(
  model: string,
  maxTokens: number,
  effort?: Effort,
): Record<string, unknown> {
  const family = modelFamily(model);
  if (family === "gpt") {
    return {
      max_completion_tokens: maxTokens,
      ...(effort ? { reasoning: { effort } } : {}),
    };
  }
  return { max_tokens: maxTokens };
}

let resolved: Promise<Record<ModelRole, string>> | null = null;

async function resolveModels(): Promise<Record<ModelRole, string>> {
  let available: Set<string> | null = null;
  try {
    const response = await listLLMModels();
    available = new Set(response.data.map(item => item.id));
  } catch (error) {
    console.warn("[Avalon] Could not read the live model catalog; using defaults.", error);
  }

  const roles: ModelRole[] = ["agent", "router", "verifier", "title"];
  const result = {} as Record<ModelRole, string>;

  for (const role of roles) {
    const preferred = process.env[ENV_KEYS[role]] || DEFAULTS[role];
    if (!available) {
      result[role] = preferred;
      continue;
    }
    if (available.has(preferred)) {
      result[role] = preferred;
      continue;
    }
    const fallback = FALLBACKS[role].find(id => available.has(id));
    if (fallback) {
      console.warn(`[Avalon] Model ${preferred} is not available; using ${fallback} for ${role}.`);
      result[role] = fallback;
    } else {
      console.warn(`[Avalon] No listed fallback for ${role}; keeping ${preferred}.`);
      result[role] = preferred;
    }
  }

  console.log("[Avalon] Models:", result);
  return result;
}

/** Resolve the four role models once against the live catalog. */
export function getModels(): Promise<Record<ModelRole, string>> {
  if (!resolved) resolved = resolveModels();
  return resolved;
}

export function resetModelsForTests(): void {
  resolved = null;
}
