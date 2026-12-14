import { LIMITS } from "./config.js";
import { chat } from "./llm.js";
import { ROUTER_SYSTEM, type Depth } from "./prompt.js";

const TASK_PATTERN =
  /(build|create|make|generate|research|compare|analy[sz]e|write|draft|report|spreadsheet|budget|summar|plan|find|look up|search|collect|review|fix|debug|code|chart|file|download|organi[sz]e|calculate|compute|how much|how many|latest|current|today|news|price|who is|steps|guide|cite|sources)/i;

const GREETING_PATTERN = /^(hi|hello|hey|thanks|thank you|ok|okay|good (morning|afternoon|evening|night))\b[.!]*$/i;

/** Deterministic fallback when the router model is unavailable. */
export function heuristicDepth(text: string): Depth {
  const trimmed = text.trim();
  if (!trimmed) return "instant";
  if (GREETING_PATTERN.test(trimmed)) return "instant";
  if (trimmed.length > 320) return "extended";
  if (TASK_PATTERN.test(trimmed)) return "extended";
  if ((trimmed.match(/\?/g)?.length ?? 0) >= 3) return "extended";
  return trimmed.length > 160 ? "extended" : "instant";
}

export type RouteDecision = { depth: Depth; source: "router" | "heuristic" };

/**
 * Ask a small fast model to choose the smallest depth that can do the job well.
 * Falls back to the deterministic heuristic on any failure.
 */
export async function routeDepth(
  text: string,
  model: string,
  signal?: AbortSignal,
): Promise<RouteDecision> {
  try {
    const result = await chat({
      model,
      messages: [
        { role: "system", content: ROUTER_SYSTEM },
        { role: "user", content: text.slice(0, 4000) },
      ],
      maxTokens: LIMITS.routerMaxTokens,
      effort: "low",
      signal,
      responseFormat: {
        type: "json_schema",
        json_schema: {
          name: "route",
          strict: true,
          schema: {
            type: "object",
            properties: { depth: { type: "string", enum: ["instant", "extended"] } },
            required: ["depth"],
            additionalProperties: false,
          },
        },
      },
    });

    const parsed = JSON.parse(result.content) as { depth?: string };
    if (parsed.depth === "instant" || parsed.depth === "extended") {
      return { depth: parsed.depth, source: "router" };
    }
  } catch (error) {
    console.warn("[Avalon] Router model failed; using heuristic:", (error as Error).message);
  }
  return { depth: heuristicDepth(text), source: "heuristic" };
}
