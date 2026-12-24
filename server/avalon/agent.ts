import type {
  Depth,
  DepthPreference,
  RunEvent,
  RunStatus,
} from "../../shared/avalon.js";
import { TOOL_LABELS } from "../../shared/avalon.js";
import { LIMITS, getModels } from "./config.js";
import { SourceRegistry, citedSourceIndexes } from "./citations.js";
import { LLMError, chat, streamChat, type ChatMessage, type ToolCall } from "./llm.js";
import { buildSystemPrompt } from "./prompt.js";
import { routeDepth } from "./router.js";
import { generateTitle } from "./title.js";
import { TOOL_DEFS, executeTool, type DraftFile } from "./tools.js";
import { verifyDraft } from "./verifier.js";
import {
  addFile,
  addSource,
  addToolEvent,
  buildMessageView,
  countMessages,
  createMessage,
  finishToolEvent,
  getHistory,
  newId,
  updateConversationTitle,
  updateMessage,
} from "./store.js";

export type RunInput = {
  conversationId: string;
  userMessageId: string;
  userText: string;
  depthPreference: DepthPreference;
  verifierEnabled: boolean;
  timeZone?: string;
  emit: (event: RunEvent) => void;
  signal: AbortSignal;
};

export type RunResult = { ok: boolean; error?: string };

const TOOL_STATUS: Record<string, { state: RunStatus; label: string }> = {
  web_search: { state: "searching", label: "Searching the web" },
  read_url: { state: "reading", label: "Reading a page" },
  run_python: { state: "computing", label: "Running Python" },
  write_file: { state: "writing", label: "Writing a file" },
  get_weather: { state: "searching", label: "Checking the weather" },
  define_word: { state: "searching", label: "Checking the dictionary" },
  github_repo: { state: "reading", label: "Looking at GitHub" },
};

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || "{}");
    return typeof parsed === "object" && parsed ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function summarizeArguments(name: string, raw: string): string {
  const args = parseArgs(raw);
  const text = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");
  switch (name) {
    case "web_search":
      return text("query").slice(0, 120) || "search";
    case "read_url":
      try {
        return new URL(text("url")).hostname;
      } catch {
        return text("url").slice(0, 80);
      }
    case "run_python":
      return text("code").trim().split("\n")[0].slice(0, 100) || "python";
    case "write_file":
      return text("filename").slice(0, 100) || "file";
    default:
      return name;
  }
}

function friendlyError(error: unknown, aborted: boolean): string {
  if (aborted) return "The run was interrupted.";
  if (error instanceof LLMError) return error.message;
  return "Avalon couldn't finish this run. Try again.";
}

/**
 * Run one assistant turn end to end: choose depth, stream the tool loop, verify the draft,
 * persist sources/files and deliver the done-report over SSE.
 */
export async function runAvalon(input: RunInput): Promise<RunResult> {
  const { emit } = input;
  const startedAt = Date.now();
  const deadline = startedAt + LIMITS.runTimeoutMs;
  const models = await getModels();

  let depth: Depth;
  let routeSource: "manual" | "router" | "heuristic";
  if (input.depthPreference === "auto") {
    const decision = await routeDepth(input.userText, models.router, input.signal);
    depth = decision.depth;
    routeSource = decision.source;
  } else {
    depth = input.depthPreference;
    routeSource = "manual";
  }

  const messageId = newId();
  await createMessage({
    id: messageId,
    conversationId: input.conversationId,
    role: "assistant",
    content: "",
    status: "running",
    depth,
    verifierEnabled: input.verifierEnabled,
  });

  emit({
    type: "message_start",
    messageId,
    conversationId: input.conversationId,
    depth,
    startedAt: new Date().toISOString(),
  });
  emit({ type: "route", depth, source: routeSource });

  const firstTurn = (await countMessages(input.conversationId)) <= 2;
  const titlePromise = firstTurn
    ? generateTitle(input.userText, models.title, input.signal).catch(() => null)
    : Promise.resolve(null);

  const history = await getHistory(input.conversationId, LIMITS.historyMessages, input.userMessageId);
  const messages: ChatMessage[] = [
    { role: "system", content: buildSystemPrompt(depth) },
    ...history,
    { role: "user", content: input.userText },
  ];

  const sources = new SourceRegistry(LIMITS.maxSources);
  const files: DraftFile[] = [];
  let nextSeq = 0;
  let finalText = "";
  let verificationStatus: "passed" | "revised" | "flagged" | "skipped" | null = null;
  let verificationIssues: string[] = [];
  let reachability = new Map<number, boolean>();

  const executeCall = async (call: ToolCall): Promise<string> => {
    const name = call.function.name;
    const detail = summarizeArguments(name, call.function.arguments);
    const label = TOOL_LABELS[name] ?? "Used a tool";
    const seq = nextSeq++;
    const eventId = await addToolEvent({ messageId, seq, name, argsSummary: detail, status: "running" });

    emit({ type: "tool", id: eventId, name, label, detail, status: "start" });
    const statusInfo = TOOL_STATUS[name];
    if (statusInfo) emit({ type: "status", state: statusInfo.state, label: statusInfo.label });

    const toolStarted = Date.now();
    const outcome = await executeTool(name, call.function.arguments, { sources, files });
    const durationMs = Date.now() - toolStarted;

    await finishToolEvent(eventId, {
      status: outcome.ok ? "done" : "error",
      resultSummary: outcome.summary,
      durationMs,
    });
    emit({
      type: "tool",
      id: eventId,
      name,
      label,
      detail: outcome.detail || detail,
      status: outcome.ok ? "done" : "error",
      durationMs,
    });

    return outcome.content;
  };

  try {
    emit({ type: "status", state: "thinking", label: depth === "instant" ? "Thinking" : "Planning" });

    const maxSteps = LIMITS.maxSteps[depth];
    for (let step = 0; step < maxSteps; step++) {
      if (input.signal.aborted) throw new DOMException("Aborted", "AbortError");
      if (Date.now() > deadline) {
        throw new LLMError("This run took too long. Try a smaller request, or ask again.");
      }

      const result = await streamChat(
        {
          model: models.agent,
          messages,
          tools: TOOL_DEFS,
          toolChoice: "auto",
          maxTokens: LIMITS.agentMaxTokens,
          effort: depth === "instant" ? "low" : "medium",
          timeZone: input.timeZone,
          signal: input.signal,
        },
        chunk => emit({ type: "delta", text: chunk }),
      );

      if (result.toolCalls.length > 0) {
        if (result.content) emit({ type: "draft_reset" });
        messages.push({
          role: "assistant",
          content: result.content || "",
          tool_calls: result.toolCalls,
        });
        for (const call of result.toolCalls) {
          const content = await executeCall(call);
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            name: call.function.name,
            content,
          });
        }
        continue;
      }

      finalText = result.content;
      break;
    }

    if (!finalText.trim()) {
      emit({ type: "status", state: "writing", label: "Writing the answer" });
      messages.push({
        role: "user",
        content:
          "You have reached the step limit. Answer now with what you have, in the person's language. Do not call tools.",
      });
      const forced = await chat({
        model: models.agent,
        messages,
        maxTokens: LIMITS.agentMaxTokens,
        effort: depth === "instant" ? "low" : "medium",
        timeZone: input.timeZone,
        signal: input.signal,
      });
      finalText = forced.content;
      if (finalText) emit({ type: "delta", text: finalText });
    }

    if (!finalText.trim()) {
      throw new LLMError("Avalon returned an empty answer. Try asking again.");
    }

    if (input.verifierEnabled) {
      emit({ type: "status", state: "verifying", label: "Checking the work" });
      const verification = await verifyDraft({
        draft: finalText,
        sources: sources.all(),
      });
      verificationStatus = verification.status;
      verificationIssues = verification.issues;
      reachability = new Map(verification.failedSources.map(item => [item.idx, false]));
      if (verification.status === "revised" && verification.finalText.trim()) {
        finalText = verification.finalText;
        emit({ type: "replace", text: finalText });
      }
      emit({ type: "verification", status: verification.status, issues: verification.issues });
    } else {
      verificationStatus = "skipped";
      verificationIssues = [];
    }

    const cited = citedSourceIndexes(finalText, sources.all());
    const collected = sources.all();
    for (const source of collected) {
      await addSource({
        messageId,
        idx: source.idx,
        title: source.title,
        url: source.url,
        domain: source.domain,
        snippet: source.snippet,
        cited: cited.has(source.idx),
        reachable: reachability.get(source.idx) ?? null,
      });
    }
    for (const file of files) {
      await addFile({ ...file, messageId });
    }

    const durationMs = Date.now() - startedAt;
    await updateMessage(messageId, {
      content: finalText,
      status: "done",
      verificationStatus,
      verificationIssues: JSON.stringify(verificationIssues),
      durationMs,
      model: models.agent,
    });

    const title = await titlePromise;
    if (title) {
      await updateConversationTitle(input.conversationId, title);
      emit({ type: "title", title });
    }

    if (collected.length > 0) {
      emit({
        type: "sources",
        sources: collected.map(source => ({
          idx: source.idx,
          title: source.title,
          url: source.url,
          domain: source.domain,
          snippet: source.snippet,
          cited: cited.has(source.idx),
          reachable: reachability.get(source.idx) ?? null,
        })),
      });
    }
    if (files.length > 0) {
      emit({
        type: "files",
        files: files.map(file => ({
          id: file.id,
          filename: file.filename,
          mime: file.mime,
          size: file.size,
        })),
      });
    }

    const view = await buildMessageView(messageId);
    if (view) emit({ type: "message_done", message: view });
    return { ok: true };
  } catch (error) {
    const aborted = input.signal.aborted || (error as Error)?.name === "AbortError";
    console.error("[Avalon] Run failed:", aborted ? "aborted" : error);

    const note = aborted
      ? "The run was interrupted."
      : "This run stopped before it could finish. Try again, or rephrase the request.";
    await updateMessage(messageId, {
      status: "error",
      content: finalText.trim() ? `${finalText.trim()}\n\n— ${note}` : note,
      durationMs: Date.now() - startedAt,
      verificationStatus: verificationStatus ?? "skipped",
      verificationIssues: JSON.stringify(verificationIssues),
    }).catch(() => undefined);

    const view = await buildMessageView(messageId).catch(() => null);
    if (view) emit({ type: "message_done", message: view });
    if (!aborted) emit({ type: "error", message: friendlyError(error, aborted) });
    return { ok: false, error: friendlyError(error, aborted) };
  }
}
