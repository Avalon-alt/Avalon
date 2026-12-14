import type { DepthPreference, RunEvent } from "@shared/avalon";
import { getAccessToken } from "./supabase";

export type StreamChatInput = {
  conversationId: string | null;
  text: string;
  depth: DepthPreference;
  verifier: boolean;
  signal?: AbortSignal;
  onEvent: (event: RunEvent) => void;
};

export class ChatRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ChatRequestError";
  }
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === "string" && body.error.trim()) return body.error;
  } catch {
    // not JSON
  }
  return response.status === 429
    ? "That is a lot of runs in one hour. Take a short pause and try again."
    : "Avalon couldn't start this run. Try again.";
}

/** POST a chat turn and dispatch each server-sent event as it arrives. */
export async function streamChat(input: StreamChatInput): Promise<void> {
  const token = await getAccessToken();
  const response = await fetch("/api/chat/stream", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      conversationId: input.conversationId,
      text: input.text,
      depth: input.depth,
      verifier: input.verifier,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
    signal: input.signal,
  });

  if (!response.ok) {
    throw new ChatRequestError(await readError(response), response.status);
  }
  if (!response.body) {
    throw new ChatRequestError("This browser can't read a streaming response.", 0);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatch = (block: string) => {
    for (const line of block.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      try {
        input.onEvent(JSON.parse(payload) as RunEvent);
      } catch {
        // Ignore a malformed frame rather than killing the run.
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      dispatch(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) dispatch(buffer);
}

export async function downloadFile(fileId: string, filename: string): Promise<void> {
  const token = await getAccessToken();
  const response = await fetch(`/api/files/${encodeURIComponent(fileId)}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error("The file could not be downloaded.");
  const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a"); link.href=url; link.download=filename; link.click(); URL.revokeObjectURL(url);
}
