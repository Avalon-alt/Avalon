import { promises as dns } from "node:dns";
import { isIP } from "node:net";
import { load } from "cheerio";

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const MAX_BYTES = 1_500_000;
const MAX_CHARS = 12_000;
const TIMEOUT_MS = 20_000;

export type PageContent = {
  title: string;
  url: string;
  text: string;
  truncated: boolean;
  links: Array<{ text: string; url: string }>;
};

export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const parts = address.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe80")) return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return false;
  }
  return true;
}

/** Reject localhost, private networks and metadata hosts before a fetch leaves the server. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("That is not a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https pages can be read.");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("That host is not reachable from the public web.");
  }
  if (isIP(host)) {
    if (isPrivateAddress(host)) throw new Error("Private and local addresses cannot be read.");
    return url;
  }
  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`The host ${host} could not be resolved.`);
  }
  if (records.length === 0 || records.some(record => isPrivateAddress(record.address))) {
    throw new Error("That host resolves to a private address and cannot be read.");
  }
  return url;
}

const MAX_REDIRECTS = 5;

/** fetch() that checks every redirect target before requesting it. */
export async function safeFetch(rawUrl: string, init: RequestInit = {}): Promise<{ response: Response; url: string }> {
  let url = await assertPublicUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(url.toString(), { ...init, redirect: "manual" });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return { response, url: url.toString() };
    await response.body?.cancel().catch(() => undefined);
    url = await assertPublicUrl(new URL(location, url).toString());
  }
  throw new Error("The page redirected too many times.");
}

function decodeBody(buffer: Buffer, contentType: string): string {
  const match = contentType.match(/charset=([\w-]+)/i);
  try {
    return new TextDecoder(match?.[1] ?? "utf-8").decode(buffer);
  } catch {
    return buffer.toString("utf-8");
  }
}

async function readCapped(response: Response): Promise<{ buffer: Buffer; truncated: boolean }> {
  if (!response.body) return { buffer: Buffer.alloc(0), truncated: false };
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  let truncated = false;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!value) continue;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      truncated = true;
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(Buffer.from(value));
  }
  return { buffer: Buffer.concat(chunks), truncated };
}

export function extractReadableText(html: string, fallbackTitle: string): { title: string; text: string } {
  const $ = load(html);
  $("script, style, noscript, svg, iframe, form, nav, footer, header, aside, button, [aria-hidden='true']").remove();

  const metaTitle =
    $("meta[property='og:title']").attr("content") ||
    $("meta[name='twitter:title']").attr("content") ||
    "";
  const title = (metaTitle || $("title").first().text() || fallbackTitle).replace(/\s+/g, " ").trim();

  const article = $("article").first();
  const main = $("main").first();
  const roleMain = $("[role='main']").first();
  const root = article.length ? article : main.length ? main : roleMain.length ? roleMain : $("body");

  root.find("p, li, h1, h2, h3, h4, h5, h6, tr, div, section, article, br").each((_, element) => {
    $(element).append("\n");
  });

  const text = root
    .text()
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { title, text };
}

function extractLinks(html: string, baseUrl: string): Array<{ text: string; url: string }> {
  const $ = load(html);
  const links: Array<{ text: string; url: string }> = [];
  const seen = new Set<string>();
  $("a[href]").each((_, element) => {
    if (links.length >= 20) return;
    const anchor = $(element);
    const raw = anchor.attr("href") ?? "";
    if (!raw || raw.startsWith("#") || raw.startsWith("javascript:") || raw.startsWith("mailto:")) return;
    let url: URL;
    try {
      url = new URL(raw, baseUrl);
    } catch {
      return;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    const key = url.toString().replace(/#.*$/, "");
    if (seen.has(key)) return;
    seen.add(key);
    const text = (anchor.text() || anchor.attr("aria-label") || "").replace(/\s+/g, " ").trim();
    if (text.length < 3) return;
    links.push({ text: text.slice(0, 90), url: key });
  });
  return links;
}

/** Fetch a public page and return readable text, capped for the model context. */
export async function fetchPage(rawUrl: string): Promise<PageContent> {
  const { response, url } = await safeFetch(rawUrl, {
    headers: {
      "user-agent": USER_AGENT,
      accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
      "accept-language": "en-US,en;q=0.8",
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`The page returned HTTP ${response.status}.`);
  }
  const contentType = response.headers.get("content-type") ?? "text/html";
  const isText =
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml") ||
    contentType.startsWith("text/plain") ||
    contentType.startsWith("text/markdown");
  if (!isText) {
    throw new Error(`That link is ${contentType.split(";")[0]}, which Avalon cannot read as text yet.`);
  }

  const { buffer, truncated: bytesTruncated } = await readCapped(response);
  const html = decodeBody(buffer, contentType);

  const { title, text } = contentType.includes("text/html") || contentType.includes("xhtml")
    ? extractReadableText(html, url)
    : { title: url, text: html };

  const truncated = bytesTruncated || text.length > MAX_CHARS;
  return {
    title: title || url,
    url,
    text: text.slice(0, MAX_CHARS),
    truncated,
    links: extractLinks(html, url),
  };
}
