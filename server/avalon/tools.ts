import { nanoid } from "nanoid";
import { LIMITS } from "./config.js";
import { SourceRegistry, domainOf } from "./citations.js";
import { fetchPage } from "./fetchPage.js";
import { formatPythonResult, runPython } from "./python.js";
import { searchWeb } from "./search.js";
import { define, githubRepo, weather } from "./connectors.js";
import type { ToolDef } from "./llm.js";

export type DraftFile = {
  id: string;
  filename: string;
  mime: string;
  size: number;
  content: string;
};

export type ToolOutcome = {
  ok: boolean;
  /** What the model sees as the tool result. */
  content: string;
  /** One-line summary for the activity ledger. */
  summary: string;
  /** Short human-readable detail (query, domain, filename). */
  detail: string;
};

export type ToolContext = {
  sources: SourceRegistry;
  files: DraftFile[];
};

export const TOOL_DEFS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the live web. Returns numbered results with title, URL and snippet. Prefer primary sources.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "The search query." },
          max_results: {
            type: "integer",
            minimum: 1,
            maximum: 8,
            description: "How many results to return (default 5).",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_url",
      description:
        "Read a public web page and return its readable text. Use it to verify a claim before citing it.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "The public http(s) URL to read." },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_python",
      description:
        "Best-effort Python 3 execution (20 second limit). Turned off unless the server operator enables it. Returns stdout, stderr and exit code; report failures honestly and never invent a result.",
      parameters: {
        type: "object",
        properties: {
          code: { type: "string", description: "The Python source to run. Print the values you need." },
        },
        required: ["code"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description:
        "Save a downloadable deliverable as .md, .txt, .csv, .json, or self-contained .html (for example, an offline browser calculator).",
      parameters: {
        type: "object",
        properties: {
          filename: { type: "string", description: "File name with extension, e.g. budget.md" },
          content: { type: "string", description: "The complete file content." },
        },
        required: ["filename", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_weather",
      description: "Current weather and today's forecast for a city.",
      parameters: { type: "object", properties: { place: { type: "string" } }, required: ["place"] },
    },
  },
  {
    type: "function",
    function: {
      name: "define_word",
      description: "Dictionary meanings of one English word.",
      parameters: { type: "object", properties: { word: { type: "string" } }, required: ["word"] },
    },
  },
  {
    type: "function",
    function: {
      name: "github_repo",
      description: "Facts about a public GitHub repository, given as owner/name.",
      parameters: { type: "object", properties: { repo: { type: "string" } }, required: ["repo"] },
    },
  },
];

const CONNECTORS = {
  get_weather: { run: weather, argument: "place" },
  define_word: { run: define, argument: "word" },
  github_repo: { run: githubRepo, argument: "repo" },
} as const;

const MIME_BY_EXTENSION: Record<string, string> = {
  md: "text/markdown",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  html: "text/html",
};

export function sanitizeFilename(input: string): string {
  const base = input.split(/[\\/]/).pop()?.trim() || "avalon-file";
  const cleaned = base.replace(/[^\w.\- ()]/g, "_").replace(/\s+/g, " ").slice(0, 120).trim();
  return cleaned || "avalon-file";
}

export function mimeFor(filename: string): string | null {
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[extension] ?? null;
}

function parseArguments(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || "{}");
    return typeof parsed === "object" && parsed ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function stringArg(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  return typeof value === "string" ? value : "";
}

/** Execute one tool call. Errors are returned to the model as readable text, never thrown. */
export async function executeTool(
  name: string,
  rawArguments: string,
  context: ToolContext,
): Promise<ToolOutcome> {
  const args = parseArguments(rawArguments);

  try {
    if (Object.hasOwn(CONNECTORS, name)) {
      const connector = CONNECTORS[name as keyof typeof CONNECTORS];
      const value = stringArg(args, connector.argument).trim().slice(0, 140);
      const answer = await connector.run(value);
      const source = context.sources.add({ title: answer.title, url: answer.url, snippet: answer.text.slice(0, 240) });
      return { ok: true, content: `${answer.text}${source ? ` [${source.idx}]` : ""}`, summary: "Done", detail: value };
    }
    switch (name) {
      case "web_search": {
        const query = stringArg(args, "query").trim();
        if (!query) return { ok: false, content: "Error: web_search needs a query.", summary: "Missing query", detail: "" };
        const requested = Number(args.max_results);
        const limit = Number.isFinite(requested)
          ? Math.min(Math.max(Math.trunc(requested), 1), LIMITS.maxSearchResults)
          : 5;
        const { results, providers } = await searchWeb(query, limit);
        if (results.length === 0) {
          return {
            ok: true,
            content: `No results for "${query}". Try a different phrasing or read a known URL directly.`,
            summary: "No results",
            detail: query,
          };
        }
        const lines = results
          .map(result => {
            const source = context.sources.add({ ...result, domain: result.domain });
            const prefix = source ? `[${source.idx}] ` : "";
            return `${prefix}${result.title}\n    ${result.url}\n    ${result.snippet}`;
          })
          .join("\n\n");
        const labels: Record<string, string> = {
          wikipedia: "Wikipedia",
          "google-news": "Google News",
          mdn: "MDN",
          github: "GitHub",
          duckduckgo: "the web",
        };
        const note = `\n\n(Results come from: ${providers.map(provider => labels[provider] ?? provider).join(", ")}.)`;
        return {
          ok: true,
          content: `Results for "${query}":\n\n${lines}${note}`,
          summary: `${results.length} result${results.length === 1 ? "" : "s"}`,
          detail: query,
        };
      }

      case "read_url": {
        const url = stringArg(args, "url").trim();
        if (!url) return { ok: false, content: "Error: read_url needs a URL.", summary: "Missing URL", detail: "" };
        const page = await fetchPage(url);
        const source = context.sources.add({
          title: page.title,
          url: page.url,
          snippet: page.text.slice(0, 240),
        });
        const prefix = source ? `[${source.idx}] ` : "";
        const linkLines = page.links
          .slice(0, 12)
          .map(link => `- ${link.text} — ${link.url}`)
          .join("\n");
        return {
          ok: true,
          content: `${prefix}${page.title}\n${page.url}\n\n${page.text}${page.truncated ? "\n\n(trimmed to fit)" : ""}${
            linkLines ? `\n\nLinks on this page:\n${linkLines}` : ""
          }`,
          summary: `${Math.round(page.text.length / 1000)}k characters`,
          detail: domainOf(page.url) || url,
        };
      }

      case "run_python": {
        const code = stringArg(args, "code");
        if (!code.trim()) {
          return { ok: false, content: "Error: run_python needs code.", summary: "Missing code", detail: "" };
        }
        const result = await runPython(code);
        const lines = result.stdout ? result.stdout.split("\n").length : 0;
        const summary = result.timedOut
          ? "Timed out"
          : `Exit ${result.exitCode ?? "?"}${lines ? ` · ${lines} line${lines === 1 ? "" : "s"}` : ""}`;
        return {
          ok: !result.timedOut && result.exitCode === 0,
          content: formatPythonResult(result),
          summary,
          detail: code.trim().split("\n")[0].slice(0, 80),
        };
      }

      case "write_file": {
        const filename = sanitizeFilename(stringArg(args, "filename"));
        const content = stringArg(args, "content");
        const mime = mimeFor(filename);
        if (!mime) {
          return {
            ok: false,
            content: "Error: write_file supports .md, .txt, .csv, .json and .html files only.",
            summary: "Unsupported file type",
            detail: filename,
          };
        }
        if (!content.trim()) {
          return { ok: false, content: "Error: the file content is empty.", summary: "Empty file", detail: filename };
        }
        const size = Buffer.byteLength(content, "utf8");
        if (size > LIMITS.maxFileBytes) {
          return {
            ok: false,
            content: `Error: the file is ${Math.round(size / 1024)} KB; the limit is ${LIMITS.maxFileBytes / 1024} KB.`,
            summary: "File too large",
            detail: filename,
          };
        }
        if (context.files.length >= LIMITS.maxFiles) {
          return {
            ok: false,
            content: `Error: at most ${LIMITS.maxFiles} files can be attached to one answer.`,
            summary: "Too many files",
            detail: filename,
          };
        }

        const file: DraftFile = { id: nanoid(21), filename, mime, size, content };
        context.files.push(file);
        const preview = content.length > 1800 ? `${content.slice(0, 1800)}\n… (preview trimmed)` : content;
        return {
          ok: true,
          content: `Saved ${filename} (${(size / 1024).toFixed(1)} KB). It will be attached to your answer; mention it in the done-report.\n\nFile preview:\n${preview}`,
          summary: `${(size / 1024).toFixed(1)} KB`,
          detail: filename,
        };
      }

      default:
        return { ok: false, content: `Error: unknown tool "${name}".`, summary: "Unknown tool", detail: name };
    }
  } catch (error) {
    const message = (error as Error)?.message ?? "The tool failed.";
    return { ok: false, content: `Error: ${message}`, summary: "Failed", detail: "" };
  }
}
