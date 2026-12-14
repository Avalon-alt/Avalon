import { extractCitationNumbers } from "../../shared/citations.js";

export { extractCitationNumbers, linkifyCitations } from "../../shared/citations.js";

export type CollectedSource = {
  idx: number;
  title: string;
  url: string;
  domain: string;
  snippet: string;
};

function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return url.trim();
  }
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Numbered sources for one assistant message. Numbers are assigned in discovery order and
 * stay stable for the life of the run, so [3] always points at the same page.
 */
export class SourceRegistry {
  private byUrl = new Map<string, CollectedSource>();
  private ordered: CollectedSource[] = [];

  constructor(private readonly limit = 14) {}

  add(input: {
    title?: string | null;
    url: string;
    snippet?: string | null;
    domain?: string | null;
  }): CollectedSource | null {
    const url = input.url.trim();
    if (!/^https?:\/\//i.test(url)) return null;
    const key = normalizeUrl(url);
    const existing = this.byUrl.get(key);
    if (existing) {
      if (!existing.snippet && input.snippet) existing.snippet = input.snippet.slice(0, 400);
      if ((!existing.title || existing.title === existing.url) && input.title) {
        existing.title = input.title;
      }
      return existing;
    }
    if (this.ordered.length >= this.limit) return null;

    const source: CollectedSource = {
      idx: this.ordered.length + 1,
      title: (input.title ?? "").trim() || url,
      url,
      domain: input.domain || domainOf(url),
      snippet: (input.snippet ?? "").slice(0, 400),
    };
    this.byUrl.set(key, source);
    this.ordered.push(source);
    return source;
  }

  all(): CollectedSource[] {
    return [...this.ordered];
  }

  get size(): number {
    return this.ordered.length;
  }

  get maxIndex(): number {
    return this.ordered.length;
  }

  find(idx: number): CollectedSource | undefined {
    return this.ordered.find(source => source.idx === idx);
  }
}

/**
 * Cited source numbers: explicit [n] markers plus markdown/bare URLs that match a collected
 * source. Models occasionally paste a link instead of a marker; the panel should still show it.
 */
export function citedSourceIndexes(markdown: string, sources: CollectedSource[]): Set<number> {
  const cited = new Set(extractCitationNumbers(markdown));
  const urls = new Set<string>();
  for (const match of markdown.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) {
    urls.add(normalizeUrl(match[1]));
  }
  for (const match of markdown.matchAll(/(?:^|[\s(])(https?:\/\/[^\s)<>"']+)/g)) {
    urls.add(normalizeUrl(match[1]));
  }
  for (const source of sources) {
    if (urls.has(normalizeUrl(source.url))) cited.add(source.idx);
  }
  return cited;
}
