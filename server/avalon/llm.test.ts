import { afterEach, describe, expect, it, vi } from "vitest";
import { AVA_MODEL_ID, AVA_MODEL_NAME, chat, streamChat } from "./llm.js";

const options = (text: string, system = "You are Avalon.") => ({
  model: AVA_MODEL_ID,
  messages: [{ role: "system" as const, content: system }, { role: "user" as const, content: text }],
  tools: ["web_search", "read_url", "run_python"].map(name => ({
    type: "function" as const,
    function: { name, description: name, parameters: { type: "object" } },
  })),
  maxTokens: 800,
});

afterEach(() => vi.useRealTimers());

describe("Ava 0.4 beta local inference", () => {
  it("loads the checked-in retrieval artifact", () => {
    expect(AVA_MODEL_ID).toBe("ava-0.4-beta");
    expect(AVA_MODEL_NAME).toContain("Ava 0.4 beta");
  });
  it("retrieves a supported behavior example", async () => {
    const result = await chat(options("Explain the task you are best at."));
    expect(result.content.length).toBeGreaterThan(0);
    expect(result.toolCalls).toEqual([]);
  });
  it("falls back honestly when the query is outside training vocabulary", async () => {
    const result = await chat(options("Explain quasar nucleosynthesis in a Neutrino star"));
    expect(result.content).toContain("don’t have enough matching training data");
  });
  it("routes arithmetic to the local Python tool", async () => {
    const result = await chat(options("What is 17% of 2,340?"));
    expect(result.toolCalls[0]?.function.name).toBe("run_python");
    expect(JSON.parse(result.toolCalls[0]!.function.arguments).code).toContain("17 / 100 * 2340");
  });
  it("routes current information to live search without external model inference", async () => {
    const result = await chat(options("Search the web for today's weather"));
    expect(result.toolCalls[0]?.function.name).toBe("web_search");
    expect(result.toolCalls[0]?.function.arguments).toContain("today's weather");
  });
  it("answers today-date questions directly without searching", async () => {
    const result = await chat(options("whats today date"));
    expect(result.content).toMatch(/^Today is .+ \(UTC\)\.$/);
    expect(result.toolCalls).toEqual([]);
  });
  it("uses the supplied local timezone near a UTC date boundary", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T02:30:00.000Z"));
    const result = await chat({ ...options("whats today date"), timeZone: "America/New_York" });
    expect(result.content).toBe("Today is Sunday, December 13, 2026 (EST).");
    expect(result.toolCalls).toEqual([]);
  });
  it("routes today-date questions as Instant", async () => {
    const result = await chat(options("whats today date", "You route requests for Avalon."));
    expect(JSON.parse(result.content)).toEqual({ depth: "instant" });
  });
  it("responds naturally to a short greeting", async () => {
    const result = await chat(options("yo"));
    expect(result.content).toBe("Hey — what can I help you with?");
    expect(result.toolCalls).toEqual([]);
  });
  it("summarizes page text and leaves the URL in the source card", async () => {
    const result = await chat({
      ...options("What does the page say about Ava beta?"),
      messages: [
        ...options("What does the page say about Ava beta?").messages,
        { role: "tool", name: "read_url", tool_call_id: "read-1", content: "[4] Ava Beta Release\nhttps://example.com/release\n\nAva beta uses local retrieval for short supported tasks. It falls back when examples do not match. Links on this page:\n- Home — https://example.com" },
      ],
    });
    expect(result.content).toContain("Ava beta uses local retrieval");
    expect(result.content).toContain("[4]");
    expect(result.content).not.toContain("https://example.com");
  });
  it("streams deterministic chunks matching its completion", async () => {
    const opts = options("Explain the task you are best at.");
    const complete = await chat(opts);
    const chunks: string[] = [];
    const streamed = await streamChat(opts, chunk => chunks.push(chunk));
    expect(chunks.join("")).toBe(complete.content);
    expect(streamed.content).toBe(complete.content);
  });
});
