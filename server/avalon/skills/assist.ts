/** Prompt writing, reply-style preferences, game-making basics and extra math and English. */

const ASK = String.raw`^(?:(?:what is|what's|calculate|find|compute) )?`;
const clean = (text: string) => text.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?.!]+$/, "");
const num = (value: number) => String(Number(value.toFixed(6)));

/* ---------- prompt writing ---------- */
export function solvePrompt(raw: string): string | null {
  const match = clean(raw).match(/^(?:can you |please )?(?:write|make|create|give)(?: me)? an? (?:(good|better|detailed) )?(?:(image|art|coding|code|writing|study) )?prompt (?:for|about|to) (.{3,200})$/i);
  if (!match) return null;
  const kind = (match[2] ?? "").toLowerCase();
  const task = match[3];
  if (kind === "image" || kind === "art") {
    return `Copy this and fill in the brackets:\n\n\`\`\`text\nSubject: ${task}\nSetting: [where and when]\nStyle: [photo, watercolor, pixel art, 3D render]\nLighting and color: [soft morning light, neon, muted]\nComposition: [close-up, wide shot, centered]\nLeave out: [anything you don't want]\n\`\`\``;
  }
  const role = kind.startsWith("cod") ? "an experienced software developer" : kind === "writing" ? "a skilled writer and editor" : kind === "study" ? "a patient tutor" : "an expert on this topic";
  const extra = kind.startsWith("cod") ? "\nLanguage and versions: [for example Python 3.12]\nTests: show how to check that it works."
    : kind === "study" ? "\nAsk me one question at a time and check my answer before moving on." : "";
  return `Copy this and fill in the brackets:\n\n\`\`\`text\nYou are ${role}.\nTask: ${task}\nWho it's for: [audience and what they already know]\nWhy I need it: [the goal]\nMust include: [key points]\nAvoid: [things you don't want]\nFormat and length: [for example a short list, under 200 words]${extra}\nIf anything important is unclear, ask me before answering.\n\`\`\``;
}

/* ---------- reply style ---------- */
export type Style = "casual" | "formal" | "encouraging" | "plain";

export function styleRequest(raw: string): Style | null {
  const match = clean(raw).toLowerCase().match(/^(?:please |can you )?(?:(?:be|talk|speak|reply|answer|sound)(?: to me)?(?: more)? (casual(?:ly)?|chill|friendly|formal(?:ly)?|professional(?:ly)?|encouraging(?:ly)?|supportive|normal(?:ly)?))(?: with me)?(?: please)?$/);
  if (!match) return null;
  if (/casual|chill|friendly/.test(match[1])) return "casual";
  if (/formal|professional/.test(match[1])) return "formal";
  if (/encourag|supportive/.test(match[1])) return "encouraging";
  return "plain";
}

export const STYLE_REPLY: Record<Style, string> = {
  casual: "Got it, I'll keep it casual in this chat.",
  formal: "Understood. I will keep my replies formal in this conversation.",
  encouraging: "Sure, I'll cheer you on in this chat.",
  plain: "Okay, back to my normal style.",
};

const LEAD: Record<Style, string> = { casual: "Sure thing! ", formal: "Here is the answer. ", encouraging: "You've got this! ", plain: "" };

/** Apply the latest style the user asked for earlier in this chat. */
export function inStyle(answer: string, userMessages: string[]) {
  const style = userMessages.map(styleRequest).filter(Boolean).pop();
  if (!style || !LEAD[style]) return answer;
  return answer.startsWith("```") ? `${LEAD[style].trim()}\n\n${answer}` : `${LEAD[style]}${answer}`;
}

/* ---------- HTML and game-making basics (hand-written) ---------- */
const GAME_BASICS: Record<string, string> = {
  "game loop": "A game loop repeats three steps many times a second: read input, update positions and rules, then draw. In the browser, use `requestAnimationFrame(loop)`.",
  "collision detection": "Collision detection checks whether two things touch. For rectangles: `a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y`.",
  "html canvas": "The `<canvas>` element is a drawing surface. Get its context with `canvas.getContext('2d')`, then draw with calls such as `fillRect`, `arc` and `fillText`.",
  sprite: "A sprite is a 2D image for a character or object in a game. Draw one on a canvas with `ctx.drawImage(image, x, y)`.",
  "delta time": "Delta time is how long the last frame took. Multiply movement by it so the game runs at the same speed on fast and slow screens.",
  html: "HTML describes the structure of a web page using tags such as `<h1>`, `<p>`, `<a>`, `<img>`, `<button>` and `<canvas>`. CSS styles it and JavaScript makes it respond.",
  css: "CSS styles web pages: colors, spacing, fonts and layout. A rule picks elements with a selector, for example `button { color: blue; }`.",
};

export function solveGameBasics(raw: string): string | null {
  const topic = clean(raw).toLowerCase().match(/^(?:what is|what's|define|explain)(?: an?| the)? ([a-z ]+?)(?: in (?:a )?games?| in html)?$/)?.[1];
  return topic && Object.hasOwn(GAME_BASICS, topic) ? GAME_BASICS[topic] : null;
}

/* ---------- extra math and English ---------- */
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1));
const point = String.raw`\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)`;

export function solveExtras(raw: string): string | null {
  const text = clean(raw);
  const lower = text.toLowerCase();
  const match = (pattern: string) => lower.match(new RegExp(ASK + pattern + "$"));

  const percentOf = match(String.raw`(\d+(?:\.\d+)?) is what (?:percent|percentage|%) of (\d+(?:\.\d+)?)`);
  if (percentOf && Number(percentOf[2])) return `${num((Number(percentOf[1]) / Number(percentOf[2])) * 100)}%`;

  const ratio = match(String.raw`simplify (?:the )?ratio (\d{1,9}) ?: ?(\d{1,9})`);
  if (ratio && Number(ratio[1]) && Number(ratio[2])) {
    const d = gcd(Number(ratio[1]), Number(ratio[2]));
    return `${Number(ratio[1]) / d}:${Number(ratio[2]) / d}`;
  }

  const choose = match(String.raw`(?:(\d{1,3}) choose (\d{1,3})|(\d{1,3}) ?p ?(\d{1,3}))`);
  if (choose) {
    const permutation = choose[3] !== undefined;
    const n = Number(choose[1] ?? choose[3]);
    const k = Number(choose[2] ?? choose[4]);
    if (k <= n && n <= 18) return String(factorial(n) / factorial(n - k) / (permutation ? 1 : factorial(k)));
  }

  const pair = match(String.raw`(?:the )?(distance|slope|midpoint) (?:between|from|of|through) ${point} (?:and|to) ${point}`);
  if (pair) {
    const [x1, y1, x2, y2] = pair.slice(2).map(Number);
    if (pair[1] === "distance") return num(Math.hypot(x2 - x1, y2 - y1));
    if (pair[1] === "midpoint") return `(${num((x1 + x2) / 2)}, ${num((y1 + y2) / 2)})`;
    return x1 === x2 ? "The slope is undefined: it is a vertical line." : num((y2 - y1) / (x2 - x1));
  }

  const hypotenuse = match(String.raw`(?:the )?hypotenuse (?:of (?:a )?(?:right )?triangle )?(?:with )?(?:legs |sides )?(\d+(?:\.\d+)?) and (\d+(?:\.\d+)?)`);
  if (hypotenuse) return num(Math.hypot(Number(hypotenuse[1]), Number(hypotenuse[2])));

  const binary = match(String.raw`(?:convert )?(\d{1,15}) (?:to|in|into) binary`);
  if (binary) return Number(binary[1]).toString(2);
  const fromBinary = match(String.raw`(?:convert )?(?:binary )?([01]{1,50}) (?:from binary )?(?:to|in|into) decimal`);
  if (fromBinary) return String(parseInt(fromBinary[1], 2));

  const casing = text.match(/^(?:make|convert|put|write) ["']([^"']{1,500})["'] (?:in|into|to|all)? ?(upper ?case|lower ?case|capital letters)$/i);
  if (casing) return /lower/i.test(casing[2]) ? casing[1].toLowerCase() : casing[1].toUpperCase();

  const words = text.match(/^(?:how many words (?:are )?in|count the words in) ["']([\s\S]{1,2000})["']$/i);
  if (words) {
    const count = words[1].trim().split(/\s+/).filter(Boolean).length;
    return `${count} ${count === 1 ? "word" : "words"}.`;
  }

  const palindrome = text.match(/^is ["']?([\p{L} ]{2,100}?)["']? a palindrome$/iu);
  if (palindrome) {
    const letters = [...palindrome[1].toLowerCase().replace(/ /g, "")];
    return letters.join("") === [...letters].reverse().join("") ? `Yes, "${palindrome[1]}" is a palindrome.` : `No, "${palindrome[1]}" is not a palindrome.`;
  }

  return null;
}
