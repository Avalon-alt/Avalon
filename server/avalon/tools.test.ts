import { describe, expect, it } from "vitest";
import { SourceRegistry } from "./citations.js";
import { executeTool, mimeFor, sanitizeFilename, type DraftFile } from "./tools.js";

function context() {
  const sources = new SourceRegistry();
  const files: DraftFile[] = [];
  return { sources, files };
}

describe("sanitizeFilename", () => {
  it("drops directory traversal and keeps the base name", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("reports/q3 plan.csv")).toBe("q3 plan.csv");
  });

  it("normalizes whitespace and unsafe characters", () => {
    expect(sanitizeFilename("  my   report?.md  ")).toBe("my report_.md");
  });

  it("falls back when nothing usable remains", () => {
    expect(sanitizeFilename("")).toBe("avalon-file");
  });
});

describe("mimeFor", () => {
  it("accepts the supported deliverable types only", () => {
    expect(mimeFor("plan.csv")).toBe("text/csv");
    expect(mimeFor("data.json")).toBe("application/json");
    expect(mimeFor("calculator.html")).toBe("text/html");
    expect(mimeFor("run.exe")).toBeNull();
  });
});

describe("write_file", () => {
  it("stores a sanitized file and exposes a preview to the agent and verifier", async () => {
    const ctx = context();
    const result = await executeTool(
      "write_file",
      JSON.stringify({ filename: "../planets.csv", content: "planet,diameter_km\nEarth,12742\n" }),
      ctx,
    );

    expect(result.ok).toBe(true);
    expect(ctx.files).toHaveLength(1);
    expect(ctx.files[0].filename).toBe("planets.csv");
    expect(ctx.files[0].mime).toBe("text/csv");
    expect(result.content).toContain("File preview:");
    expect(result.content).toContain("Earth,12742");
  });

  it("rejects unsupported extensions without storing a file", async () => {
    const ctx = context();
    const result = await executeTool(
      "write_file",
      JSON.stringify({ filename: "payload.exe", content: "MZ" }),
      ctx,
    );

    expect(result.ok).toBe(false);
    expect(ctx.files).toHaveLength(0);
    expect(result.content).toContain(".md, .txt, .csv, .json and .html");
  });

  it("stores a downloadable HTML calculator with the correct MIME type", async () => {
    const ctx = context();
    const result = await executeTool(
      "write_file",
      JSON.stringify({ filename: "calculator.html", content: "<!doctype html><title>Calculator</title>" }),
      ctx,
    );
    expect(result.ok).toBe(true);
    expect(ctx.files[0]?.filename).toBe("calculator.html");
    expect(ctx.files[0]?.mime).toBe("text/html");
  });

  it("rejects empty files", async () => {
    const ctx = context();
    const result = await executeTool("write_file", JSON.stringify({ filename: "notes.md", content: "   " }), ctx);
    expect(result.ok).toBe(false);
    expect(ctx.files).toHaveLength(0);
  });
});
