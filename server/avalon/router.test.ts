import { describe, expect, it } from "vitest";
import { heuristicDepth } from "./router.js";
import { parseVerifierJson } from "./verifier.js";

describe("heuristicDepth", () => {
  it("keeps greetings instant", () => {
    expect(heuristicDepth("hey")).toBe("instant");
  });

  it("keeps small arithmetic instant", () => {
    expect(heuristicDepth("What is 17% of 2,340?")).toBe("instant");
  });

  it("sends research and current-events work to extended", () => {
    expect(heuristicDepth("What are the latest AI developments this week?")).toBe("extended");
    expect(heuristicDepth("Research the best laptops under $1,000")).toBe("extended");
  });

  it("sends file creation to extended", () => {
    expect(heuristicDepth("Create a CSV of the eight planets.")).toBe("extended");
  });

  it("sends long prompts to extended", () => {
    expect(heuristicDepth("word ".repeat(80))).toBe("extended");
  });
});

describe("parseVerifierJson", () => {
  it("parses fenced JSON with surrounding prose", () => {
    const raw = 'Here is my verdict:\n```json\n{"verdict":"pass","issues":[],"revised_answer":null}\n```';
    expect(parseVerifierJson(raw)).toEqual({ verdict: "pass", issues: [], revised_answer: null });
  });

  it("parses a bare object with extra braces inside strings", () => {
    const raw = '{"verdict":"revise","issues":[{"kind":"math","detail":"Use {x} carefully"}],"revised_answer":"Fixed."}';
    expect(parseVerifierJson(raw)?.verdict).toBe("revise");
    expect(parseVerifierJson(raw)?.revised_answer).toBe("Fixed.");
  });

  it("returns null when no JSON object is present", () => {
    expect(parseVerifierJson("I cannot verify this.")).toBeNull();
    expect(parseVerifierJson('{"verdict": ')).toBeNull();
  });
});

describe("verification honesty", () => {
  it("does not claim an independent model checked claims", async () => {
    const { verifyDraft } = await import("./verifier.js");
    const outcome = await verifyDraft({ draft: "A claim.", sources: [] });
    expect(outcome.finalText).toBe("A claim.");
    expect(outcome.status).toBe("skipped");
    expect(outcome.issues.join(" ")).toContain("not independently checked");
  });
});
