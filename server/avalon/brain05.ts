import { answerWithSkills } from "./skills/index.js";

/**
 * TypeScript/Vercel-compatible behavior ported from the uploaded Ava 0.05 brain.
 * It composes only existing deterministic skills; it does not run the branch's
 * unrestricted Python process, persistent local JSON store, or experimental GRU.
 */
export function answerMultipleSkillParts(text: string): string | null {
  const input = text.trim();
  if (!input || input.includes("```") || /\b(?:remember|memorize|learn that|teach me|forget)\b/i.test(input)) return null;
  if (/\b(?:build|create|make|generate|write)\b.*\b(?:file|app|game|calculator|program|script)\b/i.test(input)) return null;

  const parts = input.split(/(?<=[?;])\s+|\n+/).map(part => part.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 4) return null;

  const answers = parts.map(part => answerWithSkills(part)?.answer ?? null);
  if (answers.some(answer => answer === null)) return null;
  return answers.map(answer => `• ${answer}`).join("\n");
}
