import { LIMITS } from "./config.js";
import { citedSourceIndexes, SourceRegistry } from "./citations.js";
import { chat, type ChatMessage, type ChatResult, type RequestOptions } from "./llm.js";
import { TOOL_DEFS, executeTool, type DraftFile, type ToolContext, type ToolOutcome } from "./tools.js";
import { answerWithSkills } from "./skills/index.js";
import { generateAva05 } from "./ava05.js";

type Ava05Source = {
  idx: number;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  cited: boolean;
};

type Ava05File = Pick<DraftFile, "filename" | "mime" | "size" | "content">;

export type Ava05RunResult = {
  text: string;
  source: "local deterministic skill" | "local deterministic answer" | "local tools" | "experimental GRU";
  sources: Ava05Source[];
  files: Ava05File[];
  activity: string[];
};

const EMPTY = { sources: [], files: [], activity: [] };
const MAX_TOOL_STEPS = 4;

type Ava05Dependencies = {
  complete: (options: RequestOptions) => Promise<ChatResult>;
  execute: (name: string, args: string, context: ToolContext) => Promise<ToolOutcome>;
};

function isAva05Fallback(text: string): boolean {
  return /^I’m Ava 0\.05 beta, Avalon’s provider-free deterministic brain/i.test(text)
    || /^I'm Ava 0\.05 beta, Avalon's provider-free deterministic brain/i.test(text)
    || /^I’m Ava 0\.4 beta, an early local retrieval model/i.test(text)
    || /^I'm Ava 0\.4 beta, an early local retrieval model/i.test(text);
}

function sourceView(text: string, registry: SourceRegistry): Ava05Source[] {
  const cited = citedSourceIndexes(text, registry.all());
  return registry.all().map(source => ({ ...source, cited: cited.has(source.idx) }));
}

/**
 * Ava 0.05 test mode: run offline skills and the existing deterministic tool loop first;
 * use the experimental GRU only when no supported local behavior or tool applies.
 */
export async function runAva05WithTools(prompt: string, dependencies: Partial<Ava05Dependencies> = {}): Promise<Ava05RunResult> {
  const clean = prompt.trim().slice(0, 500);
  if (!clean) {
    return { text: "Enter a prompt to test Ava 0.05.", source: "local deterministic answer", ...EMPTY };
  }

  const solved = answerWithSkills(clean);
  if (solved) return { text: solved.answer, source: "local deterministic skill", ...EMPTY };

  const sources = new SourceRegistry(LIMITS.maxSources);
  const files: DraftFile[] = [];
  const activity: string[] = [];
  const complete = dependencies.complete ?? chat;
  const runTool = dependencies.execute ?? executeTool;
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: "Ava 0.05 provider-free local test mode. Select only the declared deterministic local tools when supported. Use web_search and read_url for factual/current questions that need sources; report tool failures honestly. Do not invent claims or pretend tool output was checked by a language model.",
    },
    { role: "user", content: clean },
  ];

  for (let step = 0; step < MAX_TOOL_STEPS; step++) {
    const result = await complete({
      model: "ava-0.05-local-tool-router",
      messages,
      tools: TOOL_DEFS,
      toolChoice: "auto",
      maxTokens: LIMITS.agentMaxTokens,
      effort: "low",
    });

    if (result.toolCalls.length === 0) {
      if (activity.length > 0) {
        const text = result.content.trim() || "The local tools completed, but no summary was produced.";
        return { text, source: "local tools", sources: sourceView(text, sources), files: files.map(({ filename, mime, size, content }) => ({ filename, mime, size, content })), activity };
      }
      if (result.content.trim() && !isAva05Fallback(result.content.trim())) {
        return { text: result.content.trim(), source: "local deterministic answer", ...EMPTY };
      }
      const generated = generateAva05(clean);
      return { text: generated.text, source: generated.source, ...EMPTY };
    }

    messages.push({ role: "assistant", content: result.content || "", tool_calls: result.toolCalls });
    for (const call of result.toolCalls) {
      const outcome = await runTool(call.function.name, call.function.arguments, { sources, files });
      activity.push(`${call.function.name}: ${outcome.summary}${outcome.detail ? ` — ${outcome.detail}` : ""}`);
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        name: call.function.name,
        content: outcome.content,
      });
    }
  }

  const final = await complete({
    model: "ava-0.05-local-tool-router",
    messages: [...messages, { role: "user", content: "Give a concise answer using only completed tool results. Do not call tools." }],
    maxTokens: LIMITS.agentMaxTokens,
    effort: "low",
  });
  const text = final.content.trim() || "Ava reached its local tool-step limit without a final summary.";
  return { text, source: "local tools", sources: sourceView(text, sources), files: files.map(({ filename, mime, size, content }) => ({ filename, mime, size, content })), activity };
}
