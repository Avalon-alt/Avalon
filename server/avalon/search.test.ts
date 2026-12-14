import { describe, expect, it } from "vitest";
import { simplifyForNews, simplifyForWikipedia } from "./search.js";

describe("simplifyForWikipedia", () => {
  it("turns a who-is question into an entity query", () => {
    expect(simplifyForWikipedia("Who is the current CEO of Microsoft?")).toBe("CEO of Microsoft");
  });

  it("removes trailing question marks and keeps plain terms", () => {
    expect(simplifyForWikipedia("What is quantum entanglement?")).toBe("quantum entanglement");
  });

  it("leaves an already-short query usable", () => {
    expect(simplifyForWikipedia("Satya Nadella")).toBe("Satya Nadella");
  });
});

describe("simplifyForNews", () => {
  it("strips question framing, counts, filler adjectives and citation instructions", () => {
    expect(
      simplifyForNews("What are the three most important AI developments this week? Cite sources."),
    ).toBe("AI developments this week");
  });

  it("keeps a plain topic query intact", () => {
    expect(simplifyForNews("Nvidia earnings")).toBe("Nvidia earnings");
  });

  it("removes polite filler", () => {
    expect(simplifyForNews("Please tell me the latest AI news")).toBe("the latest AI news");
  });
});
