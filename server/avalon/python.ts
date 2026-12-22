import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { LIMITS } from "./config.js";

export type PythonResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
};

const MAX_OUTPUT_CHARS = 8_000;
const MAX_CODE_CHARS = 20_000;

function cap(value: string): string {
  if (value.length <= MAX_OUTPUT_CHARS) return value;
  return `${value.slice(0, MAX_OUTPUT_CHARS)}\n… output truncated (${value.length - MAX_OUTPUT_CHARS} more characters)`;
}

/**
 * Run Python in a throwaway directory with a wall clock and an address-space limit.
 *
 * This is NOT a sandbox: the code has the server's network access and user id, so it can
 * reach other processes' environment. Chat users can supply code, so it is off unless
 * AVALON_ENABLE_PYTHON=true. Only enable it where the whole server is disposable.
 */
export async function runPython(code: string): Promise<PythonResult> {
  if (process.env.AVALON_ENABLE_PYTHON !== "true") {
    throw new Error("Running Python is turned off on this server.");
  }
  if (code.length > MAX_CODE_CHARS) {
    throw new Error("The code is too long (20,000 character limit).");
  }

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "avalon-run-"));
  const script = path.join(dir, "main.py");
  await fs.writeFile(script, code, "utf8");

  return new Promise<PythonResult>(resolve => {
    const child = spawn(
      "bash",
      ["-c", `ulimit -v 524288 -t 20; exec python3 -I -B main.py`],
      {
        cwd: dir,
        env: {
          PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
          HOME: dir,
          LANG: "C.UTF-8",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, LIMITS.pythonTimeoutMs);

    child.stdout.on("data", chunk => {
      if (stdout.length < MAX_OUTPUT_CHARS * 2) stdout += chunk.toString();
    });
    child.stderr.on("data", chunk => {
      if (stderr.length < MAX_OUTPUT_CHARS * 2) stderr += chunk.toString();
    });

    const finish = async (exitCode: number | null) => {
      clearTimeout(timer);
      await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
      resolve({
        stdout: cap(stdout.trimEnd()),
        stderr: cap(stderr.trimEnd()),
        exitCode,
        timedOut,
      });
    };

    child.on("error", error => {
      stderr += `\n${error.message}`;
    });
    child.on("close", code => void finish(code));
  });
}

export function formatPythonResult(result: PythonResult): string {
  const parts: string[] = [];
  if (result.timedOut) parts.push(`Timed out after ${LIMITS.pythonTimeoutMs / 1000} seconds.`);
  parts.push(`Exit code: ${result.exitCode ?? "none"}`);
  if (result.stdout) parts.push(`stdout:\n${result.stdout}`);
  if (result.stderr) parts.push(`stderr:\n${result.stderr}`);
  if (!result.stdout && !result.stderr && !result.timedOut) parts.push("(no output)");
  return parts.join("\n\n");
}
