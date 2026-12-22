/**
 * Score Ava against the held-out benchmark (data/eval/heldout.jsonl).
 *
 *   pnpm eval:ava                      # summary table
 *   pnpm eval:ava --failures 20        # also print failing items
 *   pnpm eval:ava --json report.json   # machine-readable report
 *
 * Generate/refresh the benchmark with: python3 scripts/eval/gen_heldout.py
 * The benchmark is fresh template draws (new numbers/names/wording), so it
 * measures generalization across Ava's supported task families, not general
 * intelligence. It runs fully offline.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { AVA_MODEL_ID, chat, type ChatMessage } from "../server/avalon/llm.js";
import { SourceRegistry } from "../server/avalon/citations.js";
import { executeTool } from "../server/avalon/tools.js";

type Item = {
  id: string;
  family: string;
  prompt: string;
  gold: string | null;
  accept?: string[];
  contains?: string[];
  function?: string;
  tests?: string;
  abstain?: boolean;
};

// The benchmark runs its own prompts locally, including "what does this program print".
process.env.AVALON_ENABLE_PYTHON = "true";

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const showFailures = Number(flag("--failures") ?? 0);
const jsonOut = flag("--json");
const only = flag("--family");

const load = (file: string): Item[] => readFileSync(new URL(`../data/eval/${file}`, import.meta.url), "utf8").split("\n").filter(Boolean).map(line => JSON.parse(line));
const files = (flag("--set") ?? "heldout,robustness").split(",");
const items: Item[] = files.flatMap(name => load(`${name}.jsonl`));

const RUN_PYTHON_TOOL = {
  type: "function" as const,
  function: { name: "run_python", description: "Run Python", parameters: { type: "object", properties: { code: { type: "string" } } } },
};

async function ask(prompt: string): Promise<string> {
  const messages: ChatMessage[] = [
    { role: "system", content: "You are Ava, a helpful assistant." },
    { role: "user", content: prompt },
  ];
  for (let round = 0; round < 4; round++) {
    const result = await chat({ model: AVA_MODEL_ID, messages, tools: [RUN_PYTHON_TOOL], maxTokens: 800 });
    if (!result.toolCalls.length) return result.content;
    messages.push({ role: "assistant", content: result.content || null, tool_calls: result.toolCalls });
    for (const call of result.toolCalls) {
      const outcome = await executeTool(call.function.name, call.function.arguments, { sources: new SourceRegistry(), files: [] });
      messages.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: outcome.content });
    }
  }
  return "";
}

const norm = (s: string) => s.normalize("NFKC").replace(/```[a-z]*\n?/gi, "").replace(/[`*]/g, "").trim().replace(/[.!]+$/, "").replace(/\s+/g, " ").toLowerCase();

function endsWithAnswer(response: string, gold: string): boolean {
  const r = norm(response), g = norm(gold);
  if (r === g) return true;
  if (!r.endsWith(g)) return false;
  const before = r[r.length - g.length - 1];
  return before === " " || before === "=" || before === ":";
}

function codeBlock(text: string): string {
  return text.match(/```(?:python)?\n([\s\S]*?)```/i)?.[1] ?? text;
}

const ABSTAINS = /don.t have enough|can.t|cannot|unable|undefined|not able|couldn.t/i;

function score(item: Item, response: string): boolean {
  if (item.abstain) return ABSTAINS.test(response);
  if (item.tests && item.function) {
    const code = `${codeBlock(response)}\n\n${item.tests}\nprint("ok")`;
    const run = spawnSync("python3", ["-I", "-c", code], { encoding: "utf8", timeout: 10_000 });
    return run.status === 0 && run.stdout.trim() === "ok";
  }
  if (item.contains) return item.contains.some(k => norm(response).includes(k.toLowerCase()));
  if (item.accept) return item.accept.some(a => endsWithAnswer(response, a));
  if (item.family === "coding.program_output") return norm(codeBlock(response)) === norm(item.gold ?? "");
  return item.gold !== null && endsWithAnswer(response, item.gold);
}

const stats = new Map<string, { pass: number; total: number }>();
const failures: { id: string; family: string; prompt: string; gold: string | null; response: string }[] = [];
for (const item of items) {
  if (only && !item.family.startsWith(only)) continue;
  const response = await ask(item.prompt).catch(error => `ERROR ${(error as Error).message}`);
  const ok = score(item, response);
  const s = stats.get(item.family) ?? { pass: 0, total: 0 };
  s.total++; if (ok) s.pass++;
  stats.set(item.family, s);
  if (!ok) failures.push({ id: item.id, family: item.family, prompt: item.prompt.slice(0, 160), gold: item.gold ?? (item.contains?.join("|") ?? item.tests ?? null), response: response.slice(0, 160) });
}

const groups = new Map<string, { pass: number; total: number }>();
let pass = 0, total = 0;
const rows = [...stats.entries()].sort(([a], [b]) => a.localeCompare(b));
for (const [family, s] of rows) {
  const g = groups.get(family.split(".")[0]) ?? { pass: 0, total: 0 };
  g.pass += s.pass; g.total += s.total; groups.set(family.split(".")[0], g);
  pass += s.pass; total += s.total;
  console.log(`${family.padEnd(30)} ${String(s.pass).padStart(4)}/${String(s.total).padEnd(4)} ${(100 * s.pass / s.total).toFixed(0).padStart(3)}%`);
}
console.log("-".repeat(46));
for (const [group, g] of groups) console.log(`${group.padEnd(30)} ${String(g.pass).padStart(4)}/${String(g.total).padEnd(4)} ${(100 * g.pass / g.total).toFixed(0).padStart(3)}%`);
console.log(`${"OVERALL".padEnd(30)} ${String(pass).padStart(4)}/${String(total).padEnd(4)} ${(100 * pass / total).toFixed(1).padStart(5)}%`);
if (showFailures) for (const f of failures.slice(0, showFailures)) console.log(`\n✗ ${f.id} [${f.family}]\n  Q: ${f.prompt.replace(/\n/g, " ⏎ ")}\n  gold: ${f.gold}\n  got:  ${f.response.replace(/\n/g, " ⏎ ")}`);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ model: AVA_MODEL_ID, pass, total, families: Object.fromEntries(stats), failures }, null, 2));
