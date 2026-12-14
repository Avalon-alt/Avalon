import { describe, expect, it } from "vitest";
import { SourceRegistry, citedSourceIndexes } from "./citations.js";

describe("SourceRegistry", () => {
  it("numbers sources in discovery order and dedupes trailing slashes", () => {
    const registry = new SourceRegistry();
    registry.add({ title: "First", url: "https://example.com/a" });
    registry.add({ title: "First again", url: "https://example.com/a/" });
    registry.add({ title: "Second", url: "https://example.org/b" });

    expect(registry.size).toBe(2);
    expect(registry.all().map(source => source.idx)).toEqual([1, 2]);
    expect(registry.find(1)?.title).toBe("First");
  });

  it("keeps a publisher display domain for redirect URLs", () => {
    const registry = new SourceRegistry();
    const source = registry.add({
      title: "Report",
      url: "https://news.google.com/rss/articles/abc",
      domain: "reuters.com",
    });
    expect(source?.domain).toBe("reuters.com");
  });

  it("rejects non-http URLs", () => {
    const registry = new SourceRegistry();
    expect(registry.add({ url: "javascript:alert(1)" })).toBeNull();
    expect(registry.size).toBe(0);
  });

  it("enforces its limit", () => {
    const registry = new SourceRegistry(2);
    registry.add({ url: "https://a.example" });
    registry.add({ url: "https://b.example" });
    expect(registry.add({ url: "https://c.example" })).toBeNull();
    expect(registry.size).toBe(2);
  });
});

describe("citedSourceIndexes", () => {
  const registry = new SourceRegistry();
  registry.add({ title: "One", url: "https://example.com/one" });
  registry.add({ title: "Two", url: "https://example.com/two" });
  const sources = registry.all();

  it("collects numbered markers", () => {
    expect([...citedSourceIndexes("See [1] and [2].", sources)]).toEqual([1, 2]);
  });

  it("recognizes a pasted markdown link that matches a collected source", () => {
    const cited = citedSourceIndexes("Details at [the report](https://example.com/two).", sources);
    expect([...cited]).toEqual([2]);
  });

  it("does not mark sources that are never referenced", () => {
    expect([...citedSourceIndexes("No citations here.", sources)]).toEqual([]);
  });
});
