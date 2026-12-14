import { describe, expect, it } from "vitest";
import { extractCitationNumbers, linkifyCitations } from "./citations.js";

describe("extractCitationNumbers", () => {
  it("finds unique markers in ascending order", () => {
    expect(extractCitationNumbers("A [3], then [1] and again [3].")).toEqual([1, 3]);
  });

  it("ignores markdown links and zero", () => {
    expect(extractCitationNumbers("A [link](https://example.com) and [0].")).toEqual([]);
  });
});

describe("linkifyCitations", () => {
  it("turns known markers into source anchors", () => {
    expect(linkifyCitations("Growth was strong [1] and steady [2].", 2)).toBe(
      "Growth was strong [\\[1\\]](#source-1) and steady [\\[2\\]](#source-2).",
    );
  });

  it("leaves unknown markers and markdown links alone", () => {
    const markdown = "See [9] and [site](https://example.com).";
    expect(linkifyCitations(markdown, 2)).toBe(markdown);
  });

  it("does not touch markers inside code spans or fences", () => {
    const markdown = "Use `items[1]` in code.\n\n```py\nvalues[2]\n```\n\nBut cite [1].";
    expect(linkifyCitations(markdown, 2)).toBe(
      "Use `items[1]` in code.\n\n```py\nvalues[2]\n```\n\nBut cite [\\[1\\]](#source-1).",
    );
  });
});
