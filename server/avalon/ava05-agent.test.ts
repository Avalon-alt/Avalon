import { describe, expect, it } from "vitest";
import { runAva05WithTools } from "./ava05-agent.js";
import type { ToolOutcome } from "./tools.js";

describe("Ava 0.05 provider-free tool mode", () => {
  it("searches and reads sources for an ordinary factual question", async () => {
    const called: string[] = [];
    const result = await runAva05WithTools("What countries are in Africa?", {
      execute: async (name, args, context): Promise<ToolOutcome> => {
        called.push(name);
        if (name === "web_search") {
          context.sources.add({ title: "African countries", url: "https://example.org/africa", snippet: "A current reference list." });
          return {
            ok: true,
            content: 'Results for Africa countries:\n\n[1] African countries\n    https://example.org/africa\n    A current reference list.',
            summary: "1 result",
            detail: JSON.parse(args).query,
          };
        }
        if (name === "read_url") {
          return {
            ok: true,
            content: "[1] African countries\nhttps://example.org/africa\n\nAfrica comprises 54 widely recognized sovereign countries. This reference lists the countries and their capitals.",
            summary: "1k characters",
            detail: "example.org",
          };
        }
        return { ok: false, content: "Unexpected tool", summary: "Unexpected", detail: name };
      },
    });

    expect(called).toEqual(["web_search", "read_url"]);
    expect(result.source).toBe("local tools");
    expect(result.text).toContain("54 widely recognized sovereign countries");
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]).toMatchObject({ url: "https://example.org/africa", cited: true });
    expect(result.activity[0]).toContain("web_search");
  });

  it("keeps the France continent fact on its local deterministic skill", async () => {
    const result = await runAva05WithTools("what is they content of france", {
      execute: async () => { throw new Error("No web tool should be needed for the supported fact"); },
    });
    expect(result.source).toBe("local deterministic skill");
    expect(result.text).toContain("mainland France is in Europe");
    expect(result.activity).toEqual([]);
  });

  it("recognizes the new normal-chat abstention and keeps raw GRU output lab-only", async () => {
    const result = await runAva05WithTools("an unsupported topic", {
      complete: async () => ({
        content: "I’m Ava 0.05 beta, Avalon’s provider-free deterministic brain. I don’t have enough matching information to answer that reliably yet.",
        toolCalls: [],
      }),
    });
    expect(result.source).toBe("experimental GRU");
  });
});
