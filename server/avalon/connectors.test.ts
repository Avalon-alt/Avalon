import { describe, expect, it } from "vitest";
import { chat } from "./llm.js";
import { TOOL_DEFS, executeTool } from "./tools.js";
import { SourceRegistry } from "./citations.js";

const ask = (content: string) => chat({ messages: [{ role: "user", content }], tools: TOOL_DEFS });
const call = async (content: string) => {
  const reply = await ask(content);
  return reply.toolCalls[0] ? `${reply.toolCalls[0].function.name} ${reply.toolCalls[0].function.arguments}` : reply.content;
};
const run = async (name: string, args: object, body: unknown, status = 200) => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => new Response(JSON.stringify(typeof body === "function" ? body(String(url)) : body), { status })) as typeof fetch;
  try { return await executeTool(name, JSON.stringify(args), { sources: new SourceRegistry(10), files: [] }); }
  finally { globalThis.fetch = real; }
};

describe("connector routing", () => {
  it.each([
    ["What's the weather in Indianapolis, IN?", 'get_weather {"place":"Indianapolis, IN"}'],
    ["define serendipity", 'define_word {"word":"serendipity"}'],
    ["what does defenestration mean?", 'define_word {"word":"defenestration"}'],
    ["show me the github repo Avalon-alt/Avalon", 'github_repo {"repo":"Avalon-alt/Avalon"}'],
    ["search the web for solar panel prices", 'web_search {"query":"solar panel prices"'],
    ["search for octopus facts", 'web_search {"query":"octopus facts"'],
  ])("%s", async (question, expected) => {
    expect(await call(question)).toContain(expected);
  });
});

describe("connector results", () => {
  it("reports weather for the requested state", async () => {
    const outcome = await run("get_weather", { place: "Portland, ME" }, (url: string) => url.includes("geocoding")
      ? { results: [{ name: "Portland", admin1: "Oregon", latitude: 1, longitude: 1 }, { name: "Portland", admin1: "Maine", latitude: 2, longitude: 2 }] }
      : { current: { temperature_2m: 0, weather_code: 71 }, daily: { temperature_2m_max: [10], temperature_2m_min: [-5], precipitation_probability_max: [40] } });
    expect(outcome.content).toContain("Portland, Maine: 32°F (0°C) and snow");
  });
  it("says so when a word is missing", async () => {
    const outcome = await run("define_word", { word: "zzzz" }, {}, 404);
    expect(outcome.content).toContain("no entry");
  });
  it("rejects a path that is not owner/name", async () => {
    const outcome = await run("github_repo", { repo: "../../users" }, {});
    expect(outcome.content).toContain("owner/name");
  });
  it("does not open a Google News redirect", async () => {
    const reply = await chat({ tools: TOOL_DEFS, messages: [
      { role: "user", content: "latest space news" },
      { role: "tool", name: "web_search", tool_call_id: "1", content: "Results:\n\n[1] Story\n    https://news.google.com/rss/articles/abc\n    A preview." },
    ] });
    expect(reply.content).toContain("**Story**: A preview. [1]");
  });
});
