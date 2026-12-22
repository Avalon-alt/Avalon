import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { formatPythonResult, runPython } from "./python.js";

describe("runPython when not enabled", () => {
  it("refuses to run code", async () => {
    vi.stubEnv("AVALON_ENABLE_PYTHON", "");
    await expect(runPython("print(1)")).rejects.toThrow("turned off");
    vi.unstubAllEnvs();
  });
});

describe("runPython", () => {
  beforeAll(() => { vi.stubEnv("AVALON_ENABLE_PYTHON", "true"); });
  afterAll(() => { vi.unstubAllEnvs(); });

  it("executes stdlib Python and returns printed output", async () => {
    const result = await runPython("print(round(0.17 * 2340, 2))");
    expect(result.exitCode).toBe(0);
    expect(result.timedOut).toBe(false);
    expect(result.stdout.trim()).toBe("397.8");
    expect(result.stderr).toBe("");
  });

  it("reports errors with a non-zero exit code", async () => {
    const result = await runPython("raise ValueError('bad input')");
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toContain("ValueError");
  });

  it("prints nothing when the program has no output", async () => {
    const result = await runPython("x = 1");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("");
  });
});

describe("formatPythonResult", () => {
  it("summarizes success with the exit code and stdout", () => {
    const text = formatPythonResult({ stdout: "397.8", stderr: "", exitCode: 0, timedOut: false });
    expect(text).toContain("Exit code: 0");
    expect(text).toContain("397.8");
  });

  it("summarizes failure with stderr", () => {
    const text = formatPythonResult({
      stdout: "",
      stderr: "Traceback: boom",
      exitCode: 1,
      timedOut: false,
    });
    expect(text).toContain("Exit code: 1");
    expect(text).toContain("Traceback: boom");
  });

  it("notes a timeout", () => {
    const text = formatPythonResult({ stdout: "", stderr: "", exitCode: null, timedOut: true });
    expect(text).toContain("Timed out");
  });
});
