import { describe, expect, it } from "vitest";
import { chat } from "./llm.js";
import { GAMES } from "./more-games.js";
import { buildSystemPrompt, TITLE_SYSTEM } from "./prompt.js";

const say = async (content: string) => (await chat({ messages: [{ role: "user", content }] })).content;
const block = (language: string, code: string) => `find the bug\n\`\`\`${language}\n${code}\n\`\`\``;

describe("bug finder", () => {
  it.each([
    [block("python", "def f(x)\n  return x"), "Line 1: This line needs a colon"],
    [block("python", "def f(a, items=[]):\n  return items"), "shared between calls"],
    [block("python", "if x = 5:\n  pass"), "Use `==`"],
    [block("python", "print(total[0)"), "no matching"],
    [block("js", "if (a == b) {}"), "Use `===`"],
    [block("js", "for (let i = 0; i <= a.length; i++) {}"), "one past the last index"],
    ["why do I get IndexError: list index out of range", "Valid indexes run from 0"],
    ["fix this bug:\ndef add(a, b)\n  return a + b", "needs a colon"],
    ["find the bug", "Paste your Python"],
    ["fix this error: Cannot read properties of undefined", "`undefined` or `null`"],
  ])("%s", async (question, expected) => {
    expect(await say(question)).toContain(expected);
  });

  it.each([
    block("python", "def f(x):\n    # if x = 1\n    print(\"a == None (\")\n    return x == 1"),
    block("python", "if (a and\n    b):\n    f(x=1)\nif f(a=1):\n    pass"),
    block("js", "const f = (a, b) => a === b && a >= 1 && b != null;"),
  ])("does not flag clean code: %s", async question => {
    expect(await say(question)).toContain("didn't spot any");
  });
});

describe("prompts, style, basics and extras", () => {
  it.each([
    ["write a prompt for planning a birthday party", "Task: planning a birthday party"],
    ["make me an image prompt for a fox in snow", "Subject: a fox in snow"],
    ["explain a game loop", "requestAnimationFrame"],
    ["what is 30 is what percent of 120", "25%"],
    ["5 choose 2", "10"],
    ["distance between (0,0) and (3,4)", "5"],
    ["hypotenuse of a right triangle with legs 6 and 8", "10"],
    ["convert 10 to binary", "1010"],
    ["is racecar a palindrome", "Yes"],
    ["how many words in \"the quick brown fox\"", "4"],
  ])("%s", async (question, expected) => {
    expect(await say(question)).toContain(expected);
  });

  it("applies the tone under the real chat prompt, never to titles", async () => {
    const ask = (system: string) => chat({ messages: [{ role: "system", content: system }, { role: "user", content: "be more casual" }, { role: "user", content: "what is 2 + 2" }] });
    expect((await ask(buildSystemPrompt("instant"))).content).toContain("Sure thing!");
    expect((await ask(TITLE_SYSTEM)).content).not.toContain("Sure thing!");
  });

  it("keeps the tone the user asked for, only in that chat", async () => {
    const reply = await chat({ messages: [{ role: "user", content: "be more casual" }, { role: "assistant", content: "ok" }, { role: "user", content: "what is 2 + 2" }] });
    expect(reply.content).toContain("Sure thing!");
    expect(await say("what is 2 + 2")).not.toContain("Sure thing!");
  });
});

describe("games", () => {
  it.each(GAMES.map(game => [game.name, game.html] as const))("%s has a script that parses", (_name, html) => {
    const script = html.match(/<script>([\s\S]*)<\/script>/)![1];
    expect(() => new Function(script)).not.toThrow();
  });

  it("writes the requested game file", async () => {
    const reply = await chat({ messages: [{ role: "user", content: "make a pong game" }], tools: [{ type: "function", function: { name: "write_file", description: "", parameters: {} } }] });
    expect(reply.toolCalls[0].function.arguments).toContain("pong.html");
  });
});
