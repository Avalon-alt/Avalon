import { load } from "cheerio";

export type SearchResult = {
  title: string;
  url: string;
  snippet: string;
  /** Publisher domain to display when the URL is an opaque redirect (Google News). */
  domain?: string;
};

export type ProviderName = "duckduckgo" | "wikipedia" | "google-news" | "mdn" | "github";

export type SearchResponse = {
  results: SearchResult[];
  providers: ProviderName[];
};

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/** Wikipedia's API rejects browser UAs from datacenter IPs; it wants a descriptive agent. */
const WIKIPEDIA_UA = "AvalonSearch/1.0 (research agent; contact: support@manus.im)";

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { expires: number; value: SearchResponse }>();

const STOPWORDS = new Set([
  "the", "and", "for", "with", "what", "who", "how", "are", "was", "were", "does", "did",
  "current", "latest", "about", "from", "that", "this", "you", "your", "can", "give", "tell",
  "one", "two", "sentence", "cite", "source", "sources", "please",
  "week", "month", "year", "today", "yesterday", "tomorrow", "recent",
  "is", "it", "to", "in", "on", "of", "or", "as", "at", "by", "be", "do", "we", "us",
  "my", "me", "up", "an", "no", "so", "if", "vs", "id",
]);

function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&#x27;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCharCode(Number(code)));
}

function queryTokens(query: string): string[] {
  const tokens = query.toLowerCase().match(/[a-z0-9][a-z0-9.+#-]+/g) ?? [];
  return [...new Set(tokens.filter(token => !STOPWORDS.has(token)))].slice(0, 12);
}

function relevance(text: string, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const haystack = text.toLowerCase();
  let score = 0;
  for (const token of tokens) if (haystack.includes(token)) score += 1;
  return score;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function dedupe(results: SearchResult[], limit: number): SearchResult[] {
  const seen = new Set<string>();
  const output: SearchResult[] = [];
  for (const result of results) {
    const key = result.url.replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(result);
    if (output.length >= limit) break;
  }
  return output;
}

async function fetchText(url: string, headers: Record<string, string> = {}): Promise<string> {
  const response = await fetch(url, {
    headers: {
      "user-agent": USER_AGENT,
      accept: "text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8",
      "accept-language": "en-US,en;q=0.8",
      ...headers,
    },
    signal: AbortSignal.timeout(10_000),
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned ${response.status}`);
  return response.text();
}

function decodeDuckDuckGoUrl(href: string): string | null {
  try {
    const normalized = href.startsWith("//") ? `https:${href}` : href;
    const url = new URL(normalized, "https://duckduckgo.com");
    if (url.hostname.endsWith("duckduckgo.com") && url.pathname === "/l/") {
      const target = url.searchParams.get("uddg");
      if (!target) return null;
      const parsed = new URL(target);
      return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.hostname.endsWith("duckduckgo.com")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** DuckDuckGo Lite: table rows with a.result-link and td.result-snippet. */
export function parseDuckDuckGoLite(html: string): SearchResult[] {
  const $ = load(html);
  const results: SearchResult[] = [];
  $("a.result-link").each((_, element) => {
    const anchor = $(element);
    const url = decodeDuckDuckGoUrl(anchor.attr("href") ?? "");
    if (!url) return;
    const title = cleanText(anchor.text());
    if (!title) return;
    const row = anchor.closest("tr");
    let snippet = cleanText(row.find("td.result-snippet").text());
    if (!snippet) snippet = cleanText(row.nextAll("tr").first().find("td.result-snippet").text());
    results.push({ title, url, snippet });
  });
  return results;
}

/** DuckDuckGo HTML endpoint: .result blocks with .result__a and .result__snippet. */
export function parseDuckDuckGoHtml(html: string): SearchResult[] {
  const $ = load(html);
  const results: SearchResult[] = [];
  $(".result").each((_, element) => {
    const block = $(element);
    const anchor = block.find("a.result__a").first();
    const url = decodeDuckDuckGoUrl(anchor.attr("href") ?? "");
    if (!url) return;
    const title = cleanText(anchor.text());
    if (!title) return;
    const snippet = cleanText(block.find(".result__snippet").first().text());
    results.push({ title, url, snippet });
  });
  return results;
}

async function duckDuckGo(query: string, limit: number): Promise<SearchResult[]> {
  const encoded = encodeURIComponent(query);
  const attempts: Array<{ url: string; parse: (html: string) => SearchResult[] }> = [
    { url: `https://lite.duckduckgo.com/lite/?q=${encoded}`, parse: parseDuckDuckGoLite },
    { url: `https://html.duckduckgo.com/html/?q=${encoded}`, parse: parseDuckDuckGoHtml },
  ];
  for (const attempt of attempts) {
    try {
      const html = await fetchText(attempt.url);
      const results = dedupe(attempt.parse(html), limit);
      if (results.length > 0) return results;
    } catch {
      // provider blocked; try the next form
    }
  }
  return [];
}

/** Strip question phrasing and filler so Wikipedia's search matches entities, not sentences. */
export function simplifyForWikipedia(query: string): string {
  return query
    .replace(/^(who|what|when|where|why|how)\s+(is|are|was|were|does|do|did|can|could|would|will|has|have)\s+(the\s+)?/i, "")
    .replace(/\b(current|currently|latest|right now|now|today|please)\b/gi, "")
    .replace(/[?!.]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

async function wikipedia(query: string, limit: number): Promise<SearchResult[]> {
  const simplified = simplifyForWikipedia(query) || query;
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: simplified.slice(0, 200),
    gsrlimit: String(Math.min(limit + 2, 8)),
    prop: "extracts",
    exintro: "1",
    explaintext: "1",
    exchars: "600",
  });
  const wikiUrl = `https://en.wikipedia.org/w/api.php?${params.toString()}`;
  const wikiHeaders = {
    "user-agent": WIKIPEDIA_UA,
    "api-user-agent": WIKIPEDIA_UA,
    accept: "application/json",
  };
  let raw: string;
  try {
    raw = await fetchText(wikiUrl, wikiHeaders);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("429")) throw error;
    await new Promise(resolve => setTimeout(resolve, 1_500));
    raw = await fetchText(wikiUrl, wikiHeaders);
  }
  const data = JSON.parse(raw) as {
    query?: { pages?: Record<string, { title?: string; extract?: string }> };
  };
  const pages = Object.values(data.query?.pages ?? {})
    .filter(page => page.title)
    .sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
  return pages.map(page => ({
    title: page.title as string,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent((page.title as string).replace(/ /g, "_"))}`,
    snippet: cleanText(page.extract ?? "").slice(0, 480),
  }));
}

/** Strip question phrasing, citations and filler adjectives so Google News gets keywords. */
export function simplifyForNews(query: string): string {
  return query
    .replace(/^(what|which|who|when|where|why|how)\s+(are|is|were|was|do|does|did)\s+(the\s+)?/i, "")
    .replace(/\b(cite|sources?|give me|tell me|please|with sources)\b/gi, "")
    .replace(/\b(three|four|five|six|seven|eight|nine|ten|most|important|biggest|major|key|top|main|notable|significant)\b/gi, "")
    .replace(/[?.]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function googleNews(query: string, limit: number): Promise<SearchResult[]> {
  const searchQuery = simplifyForNews(query) || query;
  const recency = /\b(this week|past week|last week|today|yesterday)\b/i.test(query)
    ? " when:7d"
    : /\b(this month|past month|last month)\b/i.test(query)
      ? " when:30d"
      : "";
  const params = new URLSearchParams({ q: `${searchQuery}${recency}`, hl: "en-US", gl: "US", ceid: "US:en" });
  const xml = await fetchText(`https://news.google.com/rss/search?${params.toString()}`, {
    accept: "application/rss+xml,application/xml",
  });
  const $ = load(xml, { xmlMode: true });
  const results: SearchResult[] = [];
  $("item").each((index, element) => {
    if (index >= limit * 2) return;
    const item = $(element);
    const rawTitle = cleanText(item.find("title").first().text());
    const link = item.find("link").first().text().trim();
    if (!rawTitle || !link) return;
    const source = cleanText(item.find("source").first().text());
    const sourceUrl = item.find("source").attr("url") ?? "";
    let domain = "";
    try {
      domain = new URL(sourceUrl).hostname.replace(/^www\./, "");
    } catch {
      domain = "";
    }
    const suffix = source ? ` - ${source}` : "";
    const title = source && rawTitle.toLowerCase().endsWith(suffix.toLowerCase())
      ? rawTitle.slice(0, -suffix.length).trim()
      : rawTitle;
    let description = decodeEntities(cleanText(item.find("description").first().text().replace(/<[^>]+>/g, " ")));
    if (description.toLowerCase().startsWith(title.toLowerCase())) {
      description = description.slice(title.length).trim();
    }
    if (source && description.toLowerCase().endsWith(source.toLowerCase())) {
      description = description.slice(0, -source.length).trim();
    }
    description = description.replace(/^[-–—·\s]+/, "");
    const published = item.find("pubDate").first().text();
    const date = new Date(published);
    const dateLabel = Number.isNaN(date.getTime())
      ? ""
      : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const fallback = description || (source ? "Open the article for the full report." : "News report.");
    results.push({
      title: source ? `${title} — ${source}` : title,
      url: link,
      snippet: `${dateLabel ? `${dateLabel} — ` : ""}${fallback}`.slice(0, 360),
      domain: domain || undefined,
    });
  });
  return results;
}

async function mdn(query: string, limit: number): Promise<SearchResult[]> {
  const params = new URLSearchParams({ q: query.slice(0, 120), locale: "en-US" });
  const raw = await fetchText(`https://developer.mozilla.org/api/v1/search?${params.toString()}`, {
    accept: "application/json",
  });
  const data = JSON.parse(raw) as {
    documents?: Array<{ mdn_url?: string; title?: string; summary?: string }>;
  };
  return (data.documents ?? [])
    .filter(document => document.mdn_url && document.title)
    .slice(0, limit)
    .map(document => ({
      title: `${document.title} — MDN`,
      url: `https://developer.mozilla.org${document.mdn_url}`,
      snippet: cleanText(document.summary ?? "").slice(0, 320),
    }));
}

async function github(query: string, limit: number): Promise<SearchResult[]> {
  const params = new URLSearchParams({ q: query.slice(0, 120), per_page: String(Math.min(limit, 5)) });
  const raw = await fetchText(`https://api.github.com/search/repositories?${params.toString()}`, {
    accept: "application/vnd.github+json",
  });
  const data = JSON.parse(raw) as {
    items?: Array<{
      full_name?: string;
      html_url?: string;
      description?: string | null;
      stargazers_count?: number;
      language?: string | null;
    }>;
  };
  return (data.items ?? [])
    .filter(item => item.full_name && item.html_url)
    .map(item => ({
      title: item.full_name as string,
      url: item.html_url as string,
      snippet: `${item.description ?? "GitHub repository"}${item.language ? ` · ${item.language}` : ""}${
        typeof item.stargazers_count === "number" ? ` · ${item.stargazers_count.toLocaleString("en-US")} stars` : ""
      }`,
    }));
}

const WANTS_NEWS = /\b(news|latest|today|yesterday|this week|announced|announcement|released|release|launch|launched|acquired|acquisition|funding|pricing|price|2025|2026)\b/i;
const WANTS_CODE = /\b(api|sdk|library|package|npm|pip|react|javascript|typescript|python|css|html|node(?:\.js)?|documentation|docs?|github|framework|compiler|database|sql|terminal|command)\b/i;

type ProviderRun = { provider: ProviderName; results: SearchResult[]; priority: number };

function emptyRun(provider: ProviderName, error: unknown): ProviderRun {
  if (process.env.AVALON_DEBUG_SEARCH) {
    console.warn(`[search] ${provider} failed:`, error instanceof Error ? error.message : error);
  }
  return { provider, results: [], priority: 9 };
}

/**
 * Search the live web across several sources. General engines are attempted first; when they
 * are blocked (common on datacenter IPs) the layer falls back to Wikipedia, Google News and —
 * for technical questions — MDN and GitHub. Results are filtered for relevance and merged.
 */
export async function searchWeb(query: string, limit = 5): Promise<SearchResponse> {
  const trimmed = query.trim().slice(0, 240);
  if (!trimmed) throw new Error("The search query is empty.");

  const key = `${trimmed.toLowerCase()}::${limit}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;

  const tokens = queryTokens(trimmed);
  const wantsNews = WANTS_NEWS.test(trimmed);
  const wantsCode = WANTS_CODE.test(trimmed);
  const wantsOfficeholder = /\b(ceo|chief executive|president|founder|head of|leader)\b/i.test(trimmed);

  const jobs: Array<Promise<ProviderRun>> = [
    duckDuckGo(trimmed, limit)
      .then(results => ({ provider: "duckduckgo" as const, results, priority: wantsNews || wantsCode ? 2 : 0 }))
      .catch(error => emptyRun("duckduckgo", error)),
    googleNews(trimmed, limit)
      .then(results => ({ provider: "google-news" as const, results, priority: wantsNews ? 0 : 3 }))
      .catch(error => emptyRun("google-news", error)),
  ];

  if (!wantsNews) {
    jobs.push(
      wikipedia(trimmed, limit)
        .then(results => ({ provider: "wikipedia" as const, results, priority: wantsNews ? 2 : wantsCode ? 2 : 1 }))
        .catch(error => emptyRun("wikipedia", error)),
    );
  }

  if (wantsCode) {
    jobs.push(
      mdn(trimmed, limit)
        .then(results => ({ provider: "mdn" as const, results, priority: 0 }))
        .catch(error => emptyRun("mdn", error)),
      github(trimmed, limit)
        .then(results => ({ provider: "github" as const, results, priority: 1 }))
        .catch(error => emptyRun("github", error)),
    );
  }

  const runs = (await Promise.all(jobs)).filter(run => run.results.length > 0);
  if (runs.length === 0) {
    throw new Error("Web search is unavailable right now. Try again in a moment.");
  }

  const scored: Array<{ result: SearchResult; provider: ProviderName; priority: number; score: number; order: number }> = [];
  let order = 0;
  for (const run of runs) {
    for (const result of run.results) {
      let score = relevance(`${result.title} ${result.snippet}`, tokens);
      if (wantsOfficeholder) {
        const hay = `${result.title} ${result.snippet}`.toLowerCase();
        // Past-tense bios ("was the CEO of ...") are poor answers to "who is ...".
        if (/\bwas\b[^.]{0,80}\b(ceo|chief executive officer)\b/.test(hay)) score -= 2;
        else if (/\b(is|serves as|has been|became)\b[^.]{0,80}\b(ceo|chief executive officer)\b/.test(hay)) score += 1;
        if (!/gaming/i.test(trimmed) && /microsoft gaming/i.test(hay)) score -= 1;
        // "CEO of Microsoft" (exact) beats "CEO of Microsoft Gaming" for an unqualified query.
        const raw = `${result.title} ${result.snippet}`;
        for (const token of tokens.slice(0, 4)) {
          const name = token.charAt(0).toUpperCase() + token.slice(1);
          const exact = new RegExp(`\\b(CEO|chief executive officer)( \\(CEO\\))? of (the )?${escapeRegExp(name)}(?!\\s+[A-Z])`);
          if (exact.test(raw)) {
            score += 1;
            break;
          }
        }
      }
      if (process.env.AVALON_DEBUG_SEARCH) {
        console.warn(`[search] ${run.provider} score=${score} "${result.title}"`);
      }
      scored.push({
        result,
        provider: run.provider,
        priority: run.priority,
        score,
        order: order++,
      });
    }
  }

  const anyRelevant = scored.some(item => item.score > 0);
  const ranked = scored
    .filter(item => !anyRelevant || item.score > 0)
    .sort((a, b) => a.priority - b.priority || b.score - a.score || a.order - b.order);

  const merged = dedupe(
    ranked.map(item => item.result),
    limit,
  );
  if (merged.length === 0) {
    throw new Error("Web search returned nothing relevant. Try a different phrasing.");
  }

  const providers = [...new Set(
    ranked
      .filter(item => merged.includes(item.result))
      .map(item => item.provider),
  )];
  const value: SearchResponse = { results: merged, providers };
  cache.set(key, { expires: Date.now() + CACHE_TTL_MS, value });
  return value;
}
