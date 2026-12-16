import { describe, expect, it } from "vitest";
import { ava05Info, generateAva05 } from "./ava05.js";

describe("Ava 0.05 experimental local inference", () => {
  it("loads the trained checkpoint and generates a bounded response without external services", () => {
    expect(ava05Info.examples).toBe(2621);
    expect(ava05Info.architecture).toContain("Character-level GRU");
    const output = generateAva05("Hello Ava");
    expect(output.text.length).toBeGreaterThan(0);
    expect(output.text.length).toBeLessThanOrEqual(400);
    expect(output.source).toBe("experimental GRU");
  });
  it("solves arithmetic with the local deterministic skill rather than guessing with the GRU", () => {
    expect(generateAva05("2+2")).toMatchObject({ source: "local deterministic skill", text: "2 + 2 = 4." });
  });
  it("answers the France continent question locally, including the observed typo", () => {
    const output = generateAva05("what is they content of france");
    expect(output.source).toBe("local deterministic skill");
    expect(output.text).toContain("mainland France is in Europe");
    expect(output.text).toContain("overseas regions and territories outside Europe");
  });
  it("routes a standard France continent question to the local geography skill", () => {
    expect(generateAva05("What continent is France in?")).toMatchObject({
      source: "local deterministic skill",
      text: expect.stringContaining("mainland France is in Europe"),
    });
  });
  it("returns a local prompt hint for empty input", () => {
    expect(generateAva05("  ").text).toContain("Enter a prompt");
  });
});
