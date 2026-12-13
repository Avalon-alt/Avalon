import type { CollectedSource } from "./citations";
import { LIMITS } from "./config";
import { chat } from "./llm";
import { buildVerifierPrompt } from "./prompt";
import type { VerificationStatus } from "@shared/avalon";

export type VerifierOutcome = {
  status: VerificationStatus;
  issues: string[];
  finalText: string;
  failedSources: Array<{ idx: number; url: string }>;
};

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function urlResponds(url: string): Promise<boolean> {
  const attempt = async (method: "HEAD" | "GET"): Promise<boolean> => {
    const response = await fetch(url, {
      method,
      redirect: "follow",
      signal: AbortSignal.timeout(7000),
      headers: {
        "user-agent": USER_AGENT,
        ...(method === "GET" ? { range: "bytes=0-0" } : {}),
      },
    });
    // 401/403/429 mean the page exists but gates automated readers; 404/410 mean it is broken.
    if (response.status === 404 || response.status === 410 || response.status >= 500) return false;
    return response.status < 400 || [401, 403, 429].includes(response.status);
  };

  try {
    return await attempt("HEAD");
  } catch {
    try {
      return await attempt("GET");
    } catch {
      return false;
    }
  }
}

export async function checkSources(
  sources: CollectedSource[],
): Promise<Map<number, boolean>> {
  const results = new Map<number, boolean>();
  const targets = sources.slice(0, 10);
  await Promise.all(
    targets.map(async source => {
      results.set(source.idx, await urlResponds(source.url));
    }),
  );
  return results;
}

/** Pull the outermost JSON object out of a model reply, tolerating fences and prose. */
export function parseVerifierJson(raw: string): {
  verdict?: string;
  issues?: Array<{ kind?: string; detail?: string }>;
  revised_answer?: string | null;
} | null {
  const unfenced = raw.replace(/```(?:json)?\s*([\s\S]*?)```/g, "$1").trim();
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(unfenced.slice(start, end + 1));
    if (typeof parsed === "object" && parsed) return parsed;
  } catch {
    return null;
  }
  return null;
}

/**
 * Independent check of the draft against the run's evidence. The verifier may pass the
 * draft, flag issues, or return a corrected answer; it never adds new claims.
 */
export async function verifyDraft(args: {
  request: string;
  draft: string;
  evidence: string;
  sources: CollectedSource[];
  model: string;
  signal?: AbortSignal;
}): Promise<VerifierOutcome> {
  const reachability = await checkSources(args.sources);
  const failedSources = args.sources
    .filter(source => reachability.get(source.idx) === false)
    .map(source => ({ idx: source.idx, url: source.url }));

  let parsed: ReturnType<typeof parseVerifierJson> = null;
  try {
    const response = await chat({
      model: args.model,
      messages: [
        {
          role: "system",
          content:
            "You verify answers for Avalon. Be precise and quiet. Return only the JSON object requested.",
        },
        {
          role: "user",
          content: buildVerifierPrompt({
            request: args.request,
            draft: args.draft,
            evidence: args.evidence.slice(0, 9000),
            sources: args.sources.map(source => ({
              idx: source.idx,
              title: source.title,
              url: source.url,
              snippet: source.snippet,
            })),
            failedUrls: failedSources,
          }),
        },
      ],
      maxTokens: LIMITS.verifierMaxTokens,
      effort: "low",
      signal: args.signal,
    });
    parsed = parseVerifierJson(response.content);
  } catch (error) {
    console.warn("[Avalon] Verifier failed:", (error as Error).message);
  }

  if (!parsed) {
    return {
      status: "skipped",
      issues: ["The independent check could not complete, so this answer is unverified."],
      finalText: args.draft,
      failedSources,
    };
  }

  const issues = Array.isArray(parsed.issues)
    ? parsed.issues
        .map(issue => (typeof issue?.detail === "string" ? issue.detail.trim() : ""))
        .filter(Boolean)
        .slice(0, 6)
    : [];

  for (const source of failedSources) {
    const line = `Source [${source.idx}] did not respond when re-checked.`;
    if (!issues.includes(line)) issues.push(line);
  }

  if (parsed.verdict === "revise" && typeof parsed.revised_answer === "string") {
    const revised = parsed.revised_answer.trim();
    if (revised.length > 0) {
      return { status: "revised", issues, finalText: revised, failedSources };
    }
  }

  return {
    status: issues.length > 0 ? "flagged" : "passed",
    issues,
    finalText: args.draft,
    failedSources,
  };
}
