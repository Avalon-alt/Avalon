import { LIMITS } from "./config.js";
import { chat } from "./llm.js";
import { TITLE_SYSTEM } from "./prompt.js";

/** Ask the small model for a 2–6 word title; returns null when it cannot produce one. */
export async function generateTitle(
  firstMessage: string,
  model: string,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    const response = await chat({
      model,
      messages: [
        { role: "system", content: TITLE_SYSTEM },
        {
          role: "user",
          content: `Conversation starts with: "${firstMessage.slice(0, 600)}"\n\nTitle:`,
        },
      ],
      maxTokens: LIMITS.titleMaxTokens,
      signal,
    });
    const title = response.content
      .split("\n")[0]
      .replace(/^["'“”]+|["'“”]+$/g, "")
      .replace(/^title:\s*/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!title) return null;
    return title.slice(0, 80);
  } catch (error) {
    console.warn("[Avalon] Title generation failed:", (error as Error).message);
    return null;
  }
}

export function fallbackTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const words = cleaned.split(" ").slice(0, 7).join(" ");
  return (words || "New conversation").slice(0, 80);
}
