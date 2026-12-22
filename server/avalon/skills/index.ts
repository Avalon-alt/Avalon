import { solveCodeRequest, solvePattern } from "./coding.js";
import { solveComprehension } from "./comprehension.js";
import { solveGeography } from "./geography.js";
import { solveEnglish } from "./english.js";
import { solveEveryday } from "./everyday.js";
import { solveMath } from "./math.js";

export { programToRun } from "./coding.js";

export type SkillAnswer = { skill: "comprehension" | "geography" | "math" | "english" | "everyday" | "pattern" | "code"; answer: string };

/**
 * Deterministic, offline skills. Each returns null when the request is outside its
 * competence, so Ava never guesses: unanswerable prompts fall through to retrieval and
 * then to an honest "I can't answer that reliably".
 */
export function answerWithSkills(text: string): SkillAnswer | null {
  const attempts: [SkillAnswer["skill"], (t: string) => string | null][] = [
    ["geography", solveGeography],
    ["comprehension", solveComprehension],
    ["code", solveCodeRequest],
    ["pattern", solvePattern],
    ["english", solveEnglish],
    ["math", solveMath],
    ["everyday", solveEveryday],
  ];
  for (const [skill, solve] of attempts) {
    try {
      const answer = solve(text);
      if (answer) return { skill, answer };
    } catch {
      // A skill that throws is treated as "not my question".
    }
  }
  return null;
}
