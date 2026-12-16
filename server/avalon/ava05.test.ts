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
  it("returns a local prompt hint for empty input", () => {
    expect(generateAva05("  ").text).toContain("Enter a prompt");
  });
});
