import type { CollectedSource } from "./citations.js";
import { safeFetch } from "./fetchPage.js";
import type { VerificationStatus } from "../../shared/avalon.js";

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
    const { response } = await safeFetch(url, {
      method,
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

/** Check source reachability without pretending the beta can independently verify claims. */
export async function verifyDraft(args: {
  draft: string;
  sources: CollectedSource[];
}): Promise<VerifierOutcome> {
  const reachability = await checkSources(args.sources);
  const failedSources = args.sources
    .filter(source => reachability.get(source.idx) === false)
    .map(source => ({ idx: source.idx, url: source.url }));
  const issues = ["Ava 0.05 beta does not include an independent claim verifier; this answer was not independently checked."];
  for (const source of failedSources) issues.push(`Source [${source.idx}] did not respond when re-checked.`);
  return {
    status: failedSources.length > 0 ? "flagged" : "skipped",
    issues,
    finalText: args.draft,
    failedSources,
  };
}
