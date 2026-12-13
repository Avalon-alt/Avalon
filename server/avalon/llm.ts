import { ENV } from "../_core/env";
import { samplingParams, type Effort } from "./config";

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string; name?: string };

export type ToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type ChatResult = {
  content: string;
  toolCalls: ToolCall[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

type RequestOptions = {
  model: string;
  messages: ChatMessage[];
  tools?: ToolDef[];
  toolChoice?: "auto" | "none" | "required";
  maxTokens: number;
  effort?: Effort;
  responseFormat?: Record<string, unknown>;
  signal?: AbortSignal;
};

export class LLMError extends Error {
  status?: number;
  fatal: boolean;
  constructor(message: string, options: { status?: number; fatal?: boolean } = {}) {
    super(message);
    this.name = "LLMError";
    this.status = options.status;
    this.fatal = options.fatal ?? false;
  }
}

const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 3;

function apiUrl(): string {
  const base = ENV.forgeApiUrl.trim().replace(/\/$/, "");
  if (!base) throw new LLMError("The AI runtime is not configured (MANUS_API_URL is missing).", { fatal: true });
  return `${base}/v1/chat/completions`;
}

function assertKey(): void {
  if (!ENV.forgeApiKey) {
    throw new LLMError("The AI runtime is not configured (MANUS_API_KEY is missing).", { fatal: true });
  }
}

function normalizeMessages(messages: ChatMessage[]) {
  return messages.map(message => {
    if (message.role === "assistant") {
      return {
        role: "assistant",
        content: message.content ?? "",
        ...(message.tool_calls?.length ? { tool_calls: message.tool_calls } : {}),
      };
    }
    if (message.role === "tool") {
      return {
        role: "tool",
        tool_call_id: message.tool_call_id,
        ...(message.name ? { name: message.name } : {}),
        content: message.content,
      };
    }
    return { role: message.role, content: message.content };
  });
}

function buildPayload(options: RequestOptions, stream: boolean): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    model: options.model,
    messages: normalizeMessages(options.messages),
    stream,
    ...samplingParams(options.model, options.maxTokens, options.effort),
  };
  if (options.tools?.length) {
    payload.tools = options.tools;
    payload.tool_choice = options.toolChoice ?? "auto";
  }
  if (options.responseFormat) payload.response_format = options.responseFormat;
  return payload;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string };
    if (typeof parsed.error === "string") return parsed.error;
    if (parsed.error?.message) return parsed.error.message;
  } catch {
    // not JSON
  }
  return text.slice(0, 400) || response.statusText;
}

function describeStatus(status: number, message: string): LLMError {
  if (status === 412) {
    return new LLMError(
      "The AI allowance for this project is exhausted. Check the plan's AI usage before trying again.",
      { status, fatal: true },
    );
  }
  return new LLMError(message, { status });
}

/** Non-streaming completion (router, verifier, titles). */
export async function chat(options: RequestOptions): Promise<ChatResult> {
  assertKey();
  let lastError: LLMError | null = null;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(apiUrl(), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${ENV.forgeApiKey}`,
        },
        body: JSON.stringify(buildPayload(options, false)),
        signal: options.signal,
      });

      if (!response.ok) {
        const message = await readError(response);
        const error = describeStatus(response.status, message);
        if (error.fatal || !RETRYABLE_STATUS.has(response.status)) throw error;
        lastError = error;
        await sleep(500 * 2 ** attempt);
        continue;
      }

      const data = (await response.json()) as {
        choices?: Array<{
          message?: {
            content?: string | Array<{ type?: string; text?: string }>;
            tool_calls?: ToolCall[];
          };
        }>;
        usage?: ChatResult["usage"];
        error?: { message?: string };
      };

      if (data.error?.message) throw new LLMError(data.error.message);

      const message = data.choices?.[0]?.message;
      const content = Array.isArray(message?.content)
        ? message.content.map(part => part.text ?? "").join("")
        : message?.content ?? "";

      return { content: content.trim(), toolCalls: message?.tool_calls ?? [], usage: data.usage };
    } catch (error) {
      if (error instanceof LLMError) {
        if (error.fatal) throw error;
        lastError = error;
      } else if ((error as Error)?.name === "AbortError") {
        throw error;
      } else {
        lastError = new LLMError((error as Error)?.message ?? "The model request failed.");
      }
      if (attempt < MAX_ATTEMPTS - 1) await sleep(500 * 2 ** attempt);
    }
  }

  throw lastError ?? new LLMError("The model request failed.");
}

/**
 * Streaming completion. Calls onDelta for each visible content chunk. Tool-call fragments
 * are accumulated and returned whole. Cancellation follows the caller's signal.
 */
export async function streamChat(
  options: RequestOptions,
  onDelta: (text: string) => void,
): Promise<ChatResult> {
  assertKey();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 240_000);
  const forwardAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", forwardAbort, { once: true });
  }

  try {
    const response = await fetch(apiUrl(), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${ENV.forgeApiKey}`,
      },
      body: JSON.stringify(buildPayload(options, true)),
      signal: controller.signal,
    });

    if (!response.ok || !response.body) {
      const message = await readError(response);
      throw describeStatus(response.status, message);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let content = "";
    let done = false;
    const calls = new Map<number, { id: string; name: string; args: string }>();

    const handleFrame = (frame: string) => {
      for (const rawLine of frame.split("\n")) {
        const line = rawLine.trimEnd();
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data) continue;
        if (data === "[DONE]") {
          done = true;
          return;
        }
        let event: {
          error?: { message?: string };
          choices?: Array<{
            delta?: {
              content?: string;
              tool_calls?: Array<{
                index?: number;
                id?: string;
                function?: { name?: string; arguments?: string };
              }>;
            };
            finish_reason?: string | null;
          }>;
        };
        try {
          event = JSON.parse(data);
        } catch {
          continue;
        }
        if (event.error?.message) throw new LLMError(event.error.message);
        const choice = event.choices?.[0];
        if (!choice) continue;
        const delta = choice.delta ?? {};
        if (typeof delta.content === "string" && delta.content.length > 0) {
          content += delta.content;
          onDelta(delta.content);
        }
        for (const fragment of delta.tool_calls ?? []) {
          const index = fragment.index ?? 0;
          const entry = calls.get(index) ?? { id: "", name: "", args: "" };
          if (fragment.id) entry.id = fragment.id;
          const nameFragment = fragment.function?.name;
          if (nameFragment) {
            // Some proxies repeat the full function name in every delta; append only new text.
            if (!entry.name) entry.name = nameFragment;
            else if (!entry.name.endsWith(nameFragment)) entry.name += nameFragment;
          }
          if (fragment.function?.arguments) entry.args += fragment.function.arguments;
          calls.set(index, entry);
        }
      }
    };

    while (!done) {
      const { value, done: streamDone } = await reader.read();
      if (streamDone) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0 && !done) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        handleFrame(frame);
        boundary = buffer.indexOf("\n\n");
      }
    }
    if (!done && buffer.trim()) handleFrame(buffer);

    const toolCalls: ToolCall[] = [...calls.entries()]
      .sort((a, b) => a[0] - b[0])
      .filter(([, call]) => call.name.length > 0)
      .map(([index, call]) => ({
        id: call.id || `call_${index}_${Math.random().toString(36).slice(2, 10)}`,
        type: "function",
        function: { name: call.name, arguments: call.args || "{}" },
      }));

    return { content: content.trim(), toolCalls };
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", forwardAbort);
  }
}
