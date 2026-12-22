import { afterEach, describe, expect, it, vi } from "vitest";
import { AVA_MODEL_ID, AVA_MODEL_NAME, AVA_TRAINING_EXAMPLES, chat, streamChat } from "./llm.js";

const options = (text: string, system = "You are Avalon.") => ({
  model: AVA_MODEL_ID,
  messages: [{ role: "system" as const, content: system }, { role: "user" as const, content: text }],
  tools: ["web_search", "read_url", "run_python", "write_file"].map(name => ({
    type: "function" as const,
    function: { name, description: name, parameters: { type: "object" } },
  })),
  maxTokens: 800,
});

afterEach(() => vi.useRealTimers());

describe("Ava 0.05 beta local inference", () => {
  it("loads the checked-in retrieval artifact", () => {
    expect(AVA_MODEL_ID).toBe("ava-0.05-beta");
    expect(AVA_MODEL_NAME).toContain("Ava 0.05 beta");
    expect(AVA_TRAINING_EXAMPLES).toBe(2621);
  });
  it("runs a program in the sandbox instead of recalling a stored output", async () => {
    const result = await chat(options("What does this Python program print?\n\n```python\nfor i in range(6):\n    print(i * 2)\n```"));
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0].function.name).toBe("run_python");
    expect(JSON.parse(result.toolCalls[0].function.arguments).code).toContain("range(6)");
  });
  it("shows the sandbox output of a program as a code block", async () => {
    const question = "What does this Python program print?\n\n```python\nprint(1 + 1)\n```";
    const result = await chat({
      ...options(question),
      messages: [
        { role: "system", content: "You are Ava." },
        { role: "user", content: question },
        { role: "tool", tool_call_id: "t1", name: "run_python", content: "Exit code: 0\nstdout:\n2\n" },
      ],
    });
    expect(result.content).toBe("```\n2\n```");
  });
  it("computes a median with new numbers exactly instead of reusing a stale answer", async () => {
    const result = await chat(options("Find the median of: 24681357, 97531864, 13579246, 86420975, 11235813."));
    expect(result.content).toBe("24681357");
    expect(result.content).not.toBe("19");
    expect(result.toolCalls).toEqual([]);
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
  it("answers common arithmetic locally without requiring Python", async () => {
    const result = await chat(options("whats 2+2"));
    expect(result.content).toBe("2+2 = 4.");
    expect(result.toolCalls).toEqual([]);
  });
  it("solves a simple cash-change word problem locally instead of routing it to search", async () => {
    const result = await chat(options("A book costs $12. I buy 3 books and pay with a $50 bill. How much change should I get? Show the arithmetic."));
    expect(result.content).toBe("$50.00 - (3 × $12.00) = $14.00 in change.");
    expect(result.toolCalls).toEqual([]);
  });
  it("routes multiple supported tasks through the Ava 0.05 deterministic brain", async () => {
    const result = await chat(options("What is 2+2? What is 3+3?"));
    expect(result.content).toBe("• 2 + 2 = 4.\n• 3 + 3 = 6.");
    expect(result.toolCalls).toEqual([]);
  });
  it("calculates multiplication written with x despite casual typo wording", async () => {
    const result = await chat(options("whats is 9x9"));
    expect(result.content).toBe("9*9 = 81.");
    expect(result.toolCalls).toEqual([]);
  });
  it("answers percentage arithmetic locally", async () => {
    const result = await chat(options("What is 17% of 2,340?"));
    expect(result.content).toBe("17% of 2,340 = 397.8.");
    expect(result.toolCalls).toEqual([]);
  });
  it("does not claim a failed Python calculation succeeded", async () => {
    const opts = options("calculate this");
    const result = await chat({
      ...opts,
      messages: [...opts.messages, {
        role: "tool" as const,
        name: "run_python",
        tool_call_id: "python-1",
        content: "Exit code: 127\n\nstderr: bash: line 1: exec: python3: not found",
      }],
    });
    expect(result.content).toContain("Python isn't installed");
    expect(result.content).toContain("No result was produced");
    expect(result.content).not.toContain("Calculated locally");
  });
  it("does not claim success after a Python timeout or empty output", async () => {
    const opts = options("calculate this");
    for (const content of [
      "Timed out after 20 seconds.\n\nExit code: 137",
      "Exit code: 0\n\n(no output)",
    ]) {
      const result = await chat({
        ...opts,
        messages: [...opts.messages, {
          role: "tool" as const,
          name: "run_python",
          tool_call_id: "python-empty",
          content,
        }],
      });
      expect(result.content).not.toContain("Python completed successfully");
      expect(result.content).toMatch(/timed out|without printing a result/i);
    }
  });
  it("does not answer age questions with unrelated retrieved examples", async () => {
    const result = await chat(options("how old am i"));
    expect(result.content).toContain("I don't know your age");
    expect(result.content).not.toContain("log");
    expect(result.toolCalls).toEqual([]);
  });
  it("routes calculator creation to a self-contained HTML attachment", async () => {
    const result = await chat(options("build me a calculator"));
    expect(result.toolCalls[0]?.function.name).toBe("write_file");
    const args = JSON.parse(result.toolCalls[0]!.function.arguments);
    expect(args.filename).toBe("calculator.html");
    expect(args.content).toContain("Avalon Calculator");
    expect(args.content).toContain("works offline");
  });
  it("builds Snake as a playable offline HTML attachment", async () => {
    const opts = options("make me a snake game");
    const result = await chat(opts);
    expect(result.toolCalls[0]?.function.name).toBe("write_file");
    const args = JSON.parse(result.toolCalls[0]!.function.arguments);
    expect(args.filename).toBe("snake-game.html");
    expect(args.content).toContain("<canvas id=\"board\"");
    expect(args.content).toContain("touchstart");
    expect(args.content).toContain("arrowup");
    expect(args.content).not.toMatch(/<script[^>]+src=/i);

    const saved = await chat({
      ...opts,
      messages: [...opts.messages, {
        role: "tool" as const,
        name: "write_file",
        tool_call_id: "snake-file-1",
        content: "Saved snake-game.html (4.2 KB)",
      }],
    });
    expect(saved.content).toContain("self-contained Snake game");
    expect(saved.content).toContain("keyboard and touch controls");
  });
  it("only reports file creation when the file tool confirms it succeeded", async () => {
    const opts = options("build me a calculator");
    const failed = await chat({
      ...opts,
      messages: [...opts.messages, {
        role: "tool" as const,
        name: "write_file",
        tool_call_id: "file-1",
        content: "Error: the file is too large.",
      }],
    });
    expect(failed.content).toContain("couldn't create the file");
    expect(failed.content).not.toContain("I created");
  });
  it("routes current information to live search without external model inference", async () => {
    const result = await chat(options("Search the web for today's weather"));
    expect(result.toolCalls[0]?.function.name).toBe("web_search");
    expect(result.toolCalls[0]?.function.arguments).toContain("today's weather");
  });
  it("routes an ordinary unsupported factual question to live search", async () => {
    const result = await chat(options("What countries are in Africa?"));
    expect(result.toolCalls[0]?.function.name).toBe("web_search");
    expect(result.toolCalls[0]?.function.arguments).toContain("List of sovereign states and dependent territories in Africa");
  });
  it("answers version questions locally instead of searching unrelated news", async () => {
    const result = await chat(options("what version is this?"));
    expect(result.content).toContain("Ava 0.05 beta");
    expect(result.content).toContain("not used for normal chat");
    expect(result.toolCalls).toEqual([]);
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
