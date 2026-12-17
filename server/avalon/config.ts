export type ModelRole = "agent" | "router" | "title";
export type Effort = "none" | "minimal" | "low" | "medium" | "high";

/** Product/runtime identity; the retrieval artifact remains a legacy component of this brain. */
export const AVA_MODEL_ID = "ava-0.05-beta";

export const LIMITS = {
  maxSteps: { instant: 4, extended: 16 } as const,
  runTimeoutMs: 6 * 60 * 1000,
  pythonTimeoutMs: 20_000,
  agentMaxTokens: 4096,
  routerMaxTokens: 1200,
  titleMaxTokens: 80,
  historyMessages: 16,
  maxSources: 14,
  maxFiles: 6,
  maxFileBytes: 512 * 1024,
  maxPageChars: 12_000,
  maxSearchResults: 8,
} as const;

export async function getModels(): Promise<Record<ModelRole, string>> {
  return { agent: AVA_MODEL_ID, router: AVA_MODEL_ID, title: AVA_MODEL_ID };
}

export function resetModelsForTests(): void {
  // Kept as a no-op for callers that reset configuration between tests.
}
