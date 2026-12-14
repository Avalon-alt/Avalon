import { describe, expect, it } from "vitest";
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
  it("streams deterministic chunks matching its completion", async () => {
    const opts = options("Explain the task you are best at.");
    const complete = await chat(opts);
    const chunks: string[] = [];
    const streamed = await streamChat(opts, chunk => chunks.push(chunk));
    expect(chunks.join("")).toBe(complete.content);
    expect(streamed.content).toBe(complete.content);
  });
});
