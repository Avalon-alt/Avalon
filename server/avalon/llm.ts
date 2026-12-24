import modelData from "../../data/models/ava-0.4-beta.model.json" with { type: "json" };
import { SNAKE_GAME_HTML } from "./game-templates.js";
import { GAMES, GAME_LIST } from "./more-games.js";
import { solveDebug } from "./skills/debug.js";
import { inStyle, solveExtras, solveGameBasics, solvePrompt, styleRequest, STYLE_REPLY } from "./skills/assist.js";
import { answerWithSkills, programToRun } from "./skills/index.js";
import { answerMultipleSkillParts } from "./brain05.js";
import { AVA_MODEL_ID as ACTIVE_AVA_MODEL_ID } from "./config.js";

import { LLMError, type ChatMessage, type ChatResult, type RequestOptions, type ToolCall, type ToolDef } from "./llmTypes.js";

export { LLMError };
export type { ChatMessage, ChatResult, RequestOptions, ToolCall, ToolDef };

type AvaExample = {
  id: string;
  category: string;
  query: string;
  answer: string;
  weights: Record<string, number>;
};
type AvaArtifact = {
  name: string;
  modelId: string;
  architecture: string;
  trainingExamples: number;
  idf: Record<string, number>;
  examples: AvaExample[];
};

const artifact = modelData as unknown as AvaArtifact;
export const AVA_MODEL_NAME = "Ava 0.05 beta — deterministic skills with local retrieval";
export const AVA_MODEL_ID = ACTIVE_AVA_MODEL_ID;
export const AVA_RETRIEVAL_MODEL_ID = artifact.modelId;
export const AVA_TRAINING_EXAMPLES = artifact.trainingExamples;

const TOKEN_RE = /[\p{L}\p{N}']+/gu;
const QUERY_STOPWORDS = new Set(["a", "an", "the", "is", "are", "was", "were", "what", "how", "can", "could", "would", "please", "me", "my", "i", "you", "to", "of", "for", "in", "on", "with", "and", "or", "it", "this", "that", "do", "does"]);

function tokens(text: string): string[] {
  return text.toLocaleLowerCase().match(TOKEN_RE)?.filter(token => token.length > 1 && !QUERY_STOPWORDS.has(token)) ?? [];
}

/** The numbers in a question, in order. "6,500" and "6500" count as the same number. */
const numbersIn = (text: string) => (text.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []).map(Number).join(" ");

function retrieve(query: string): { example: AvaExample; score: number } | null {
  const terms = [...new Set(tokens(query))];
  if (terms.length < 2) return null;
  const counts = new Map<string, number>();
  for (const token of terms) counts.set(token, (counts.get(token) ?? 0) + 1);
  const vector = new Map<string, number>();
  for (const [token, count] of counts) {
    const idf = artifact.idf[token];
    if (idf !== undefined) vector.set(token, (1 + Math.log(count)) * idf);
  }
  const norm = Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0));
  if (!norm) return null;
  for (const [token, value] of vector) vector.set(token, value / norm);

  let best: { example: AvaExample; score: number; overlap: number } | null = null;
  const numbers = numbersIn(query);
  for (const example of artifact.examples) {
    // A stored answer to a sum with other numbers is simply wrong, however alike the wording.
    if (numbersIn(example.query) !== numbers) continue;
    let score = 0;
    for (const [token, weight] of vector) score += weight * (example.weights[token] ?? 0);
    const exampleTerms = new Set(tokens(example.query));
    const overlap = terms.reduce((count, term) => count + (exampleTerms.has(term) ? 1 : 0), 0);
    if (!best || score > best.score) best = { example, score, overlap };
  }
  // A stored answer is only trustworthy when (almost) every content word in the question is
  // covered by the matched example. Otherwise "past tense of 'drive'" would be answered with
  // the stored "past tense of 'begin'" answer, which is a confident wrong answer.
  const unmatched = best ? terms.length - best.overlap : terms.length;
  const allowedUnmatched = terms.length <= 4 ? 0 : Math.floor(terms.length * 0.15);
  return best && best.overlap >= 2 && unmatched <= allowedUnmatched
    ? { example: best.example, score: best.score }
    : null;
}

function lastUser(messages: ChatMessage[]): string {
  return [...messages].reverse().find(message => message.role === "user")?.content ?? "";
}
function lastTool(messages: ChatMessage[]): Extract<ChatMessage, { role: "tool" }> | undefined {
  return [...messages].reverse().find((message): message is Extract<ChatMessage, { role: "tool" }> => message.role === "tool");
}
function allowedTool(options: RequestOptions, name: string): boolean {
  return options.toolChoice !== "none" && !!options.tools?.some(tool => tool.function.name === name);
}
function callTool(name: string, args: Record<string, string>): ToolCall {
  return {
    id: `ava_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    type: "function",
    function: { name, arguments: JSON.stringify(args) },
  };
}

function simpleMathAnswer(text: string): string | null {
  const percent = text.match(/(-?\d+(?:\.\d+)?)\s*%\s+of\s+(-?\d+(?:,\d{3})*(?:\.\d+)?)/i);
  if (percent) {
    const value = Number(percent[1]) / 100 * Number(percent[2].replaceAll(",", ""));
    return Number.isFinite(value) ? `${percent[1]}% of ${percent[2]} = ${Number(value.toPrecision(12))}.` : null;
  }
  const conversion = text.match(/(-?\d+(?:\.\d+)?)\s*(km|kilometers?)\s+(?:to|in)\s+(miles?)\b/i);
  if (conversion) {
    const miles = Number(conversion[1]) * 0.621371;
    return `${conversion[1]} km is about ${miles.toFixed(2)} miles.`;
  }

  const source = text.trim()
    .replace(/^(?:(?:what(?:'s|s)?|whats)\s+is|what(?:'s|s)?|whats|calculate|compute|evaluate|solve|sum of)\s*/i, "")
    .replace(/[$,]/g, "")
    .replace(/[x×]/gi, "*")
    .replace(/[÷]/g, "/")
    .replace(/[?=]+\s*$/, "")
    .trim();
  if (!/^[\d\s.+\-*/^()]+$/.test(source) || !/[+\-*/^]/.test(source)) return null;

  let cursor = 0;
  const skipSpace = () => { while (/\s/.test(source[cursor] ?? "")) cursor++; };
  const primary = (): number => {
    skipSpace();
    if (source[cursor] === "(") {
      cursor++;
      const value = expression();
      skipSpace();
      if (source[cursor++] !== ")") throw new Error("Missing closing parenthesis");
      return value;
    }
    const number = source.slice(cursor).match(/^(?:\d+(?:\.\d*)?|\.\d+)/)?.[0];
    if (!number) throw new Error("Expected a number");
    cursor += number.length;
    return Number(number);
  };
  const power = (): number => {
    const base = primary();
    skipSpace();
    return source[cursor] === "^" ? (cursor++, base ** unary()) : base;
  };
  const unary = (): number => {
    skipSpace();
    if (source[cursor] === "+") { cursor++; return unary(); }
    if (source[cursor] === "-") { cursor++; return -unary(); }
    return power();
  };
  const term = (): number => {
    let value = unary();
    while (true) {
      skipSpace();
      const operator = source[cursor];
      if (operator !== "*" && operator !== "/") break;
      cursor++;
      const right = unary();
      if (operator === "/" && right === 0) throw new Error("Division by zero");
      value = operator === "*" ? value * right : value / right;
    }
    return value;
  };
  function expression(): number {
    let value = term();
    while (true) {
      skipSpace();
      const operator = source[cursor];
      if (operator !== "+" && operator !== "-") break;
      cursor++;
      const right = term();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }
  try {
    const value = expression();
    skipSpace();
    if (cursor !== source.length || !Number.isFinite(value)) return null;
    const display = source.replace(/\s+/g, " ").trim();
    return `${display} = ${Number(value.toPrecision(12))}.`;
  } catch {
    return null;
  }
}

function mathTool(text: string): ToolCall | null {
  const percent = text.match(/(-?\d+(?:\.\d+)?)\s*%\s+of\s+(-?\d+(?:,\d{3})*(?:\.\d+)?)/i);
  if (percent) {
    const a = Number(percent[1]);
    const b = Number(percent[2].replaceAll(",", ""));
    return callTool("run_python", { code: `print(${a} / 100 * ${b})` });
  }
  const conversion = text.match(/(-?\d+(?:\.\d+)?)\s*(km|kilometers?)\b.*\b(miles?)\b/i);
  if (conversion) {
    const km = Number(conversion[1]);
    return callTool("run_python", { code: `print(${km} * 0.621371)` });
  }
  const expression = text.match(/(?:what(?:'s| is)?|whats(?:\s+is)?|calculate|compute|sum of|total of)?\s*([-+]?\d[\d,.]*(?:\s*[+\-*/×÷^x]\s*[-+]?\d[\d,.]*)+)/i);
  if (!expression) return null;
  const normalized = expression[1].replaceAll(",", "").replace(/[x×]/gi, "*").replaceAll("÷", "/").replaceAll("^", "**");
  if (!/^[\d\s.+\-*/()]+$/.test(normalized)) return null;
  return callTool("run_python", { code: `print(${normalized})` });
}

function cashChangeAnswer(text: string): string | null {
  if (!/\bchange\b/i.test(text)) return null;
  const amount = String.raw`\$?([\d,]+(?:\.\d{1,2})?)`;
  const match = text.match(new RegExp(
    String.raw`(?:costs?|price(?:\s+is)?|at)\s+${amount}[\s\S]{0,100}?\b(?:buy|bought|purchase|purchased)\s+(\d+)\b[\s\S]{0,100}?\b(?:pay|paid)\s+(?:with\s+)?(?:a\s+)?${amount}`,
    "i",
  ));
  if (!match) return null;

  const cents = (value: string) => Math.round(Number(value.replaceAll(",", "")) * 100);
  const unitPrice = cents(match[1]);
  const quantity = Number(match[2]);
  const paid = cents(match[3]);
  const change = paid - unitPrice * quantity;
  if (!Number.isSafeInteger(change) || quantity < 1 || quantity > 10000 || change < 0) return null;
  const dollars = (value: number) => `$${(value / 100).toFixed(2)}`;
  return `${dollars(paid)} - (${quantity} × ${dollars(unitPrice)}) = ${dollars(change)} in change.`;
}

function isSearchRequest(text: string): boolean {
  const query = text.trim();
  if (/^(?:please |can you |could you )?(?:search|google|find (?:information|sources))\b/i.test(query)) return true;
  if (/\b(latest|current|today|right now|news|price|weather|research|compare|look up|find sources|cite sources|search the web)\b/i.test(query)) return true;
  if (/\b(?:who|what|when|where|which|list|how many|how much)\b/i.test(query) && query.split(/\s+/).length >= 4
      && !/\b(?:version|model|are you|your name|yourself)\b/i.test(query)) return true;
  return false;
}

function versionQuestionReply(text: string): string | null {
  if (/\b(?:what|which)\s+(?:version|model)\s+(?:is\s+)?(?:this|avalon|ava)\b|\bwhat\s+version\s+are\s+you\b/i.test(text)) {
    return "This is Ava 0.05 beta: Avalon’s provider-free deterministic brain, with offline skills, bounded local tools, and a TF-IDF retrieval component trained on 2,621 examples. The experimental Frontier neural-training artifact is not used for normal chat, and this is not a general-purpose generative reasoning model.";
  }
  return null;
}

function isDateQuestion(text: string): boolean {
  const query = text.toLocaleLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
  return /\b(?:today'?s?\s+date|date\s+today|current\s+date)\b/.test(query)
    || /\bwhat(?:'s|s|\s+is)\s+(?:the\s+)?date(?:\s+today)?\b/.test(query)
    || /\bwhat(?:'s|s|\s+is)\s+today'?s?\s+date\b/.test(query)
    || /\bwhat\s+day\s+is\s+it(?:\s+today)?\b/.test(query);
}

/** Anchored, so "what time is it in Tokyo" is not answered with the user's own time. */
function isTimeQuestion(text: string): boolean {
  return /^(?:(?:what(?: is|'s|s) the (?:current )?time|what time is it|current time|time)(?: right)?(?: now)?)[?.! ]*$/i
    .test(text.trim().replace(/[’]/g, "'").replace(/\s+/g, " "));
}

const JOKE_REQUEST = /^(?:(?:can you |please )?(?:tell|give) me (?:a|another|one more) joke|another joke|say something funny)(?: please)?[?.! ]*$/i;
const JOKES = [
  "Why did the math book look worried? It had too many problems.",
  "I told my computer I needed a break, so it showed me a page with a missing link.",
  "Why was six afraid of seven? Because seven ate nine.",
  "What did zero say to eight? Nice belt.",
  "Why did the programmer go broke? They used up all their cache.",
  "Why don't scientists trust atoms? They make up everything.",
];

function greetingReply(text: string): string | null {
  const query = text.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  if (/^(?:hi|hello|hey|yo|sup|hiya|good morning|good afternoon|good evening)(?: avalon)?$/.test(query)) {
    return "Hey — what can I help you with?";
  }
  if (/^(?:thanks|thank you|thx)$/.test(query)) return "You're welcome.";
  if (/^how are you(?: doing)?$/.test(query)) return "I’m here and ready to help. What would you like to work on?";
  return null;
}

function ageQuestionReply(text: string): string | null {
  const query = text.toLocaleLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\s+/g, " ").trim();
  if (/^(?:how old am i|do you know how old i am|what(?:'s| is) my age)$/.test(query)) {
    return "I don't know your age because you haven't shared your birth date. If you give it to me, I can calculate it.";
  }
  return null;
}

function isCalculatorBuildRequest(text: string): boolean {
  return /\b(?:build|create|make|generate)\b.*\bcalculator\b|\bcalculator\b.*\b(?:build|create|make|generate)\b/i.test(text);
}

function isSnakeGameBuildRequest(text: string): boolean {
  return /\b(?:build|create|make|generate)\b.*\bsnake\b.*\bgame\b|\bsnake\s+game\b.*\b(?:build|create|make|generate)\b/i.test(text);
}

const CALCULATOR_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Avalon Calculator</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f2f4f7;color:#14202b;font:16px system-ui,sans-serif}.calc{width:min(100% - 32px,360px);padding:22px;border-radius:24px;background:#fff;box-shadow:0 16px 48px #14202b1a}.label{margin:0 0 12px;color:#617080;font-size:13px}.display{min-height:76px;padding:20px 14px;margin-bottom:14px;border-radius:14px;background:#f5f7fa;text-align:right;overflow-wrap:anywhere;font-size:32px;font-variant-numeric:tabular-nums}.keys{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}button{min-height:58px;border:0;border-radius:14px;background:#edf1f5;color:#14202b;font:600 20px system-ui,sans-serif;cursor:pointer}button:hover{filter:brightness(.96)}button:focus-visible{outline:3px solid #3a78f2;outline-offset:2px}.op{background:#e7efff;color:#174da8}.equal{background:#2463eb;color:white}.clear{background:#fee9e6;color:#972d20}
</style></head><body><main class="calc" aria-label="Calculator"><p class="label">Avalon Calculator · works offline</p><output class="display" id="display" aria-live="polite">0</output><div class="keys">
<button class="clear" data-action="clear">AC</button><button data-action="sign">±</button><button data-action="percent">%</button><button class="op" data-op="/">÷</button>
<button data-digit="7">7</button><button data-digit="8">8</button><button data-digit="9">9</button><button class="op" data-op="*">×</button>
<button data-digit="4">4</button><button data-digit="5">5</button><button data-digit="6">6</button><button class="op" data-op="-">−</button>
<button data-digit="1">1</button><button data-digit="2">2</button><button data-digit="3">3</button><button class="op" data-op="+">+</button>
<button data-action="clear-entry">CE</button><button data-digit="0">0</button><button data-digit=".">.</button><button class="equal" data-action="equals">=</button></div></main>
<script>
(()=>{const display=document.getElementById('display');let value='0',stored=null,operator=null,replace=true;const show=()=>display.textContent=value;const compute=(a,b,op)=>op==='+'?a+b:op==='-'?a-b:op==='*'?a*b: b===0?NaN:a/b;function press(button){const digit=button.dataset.digit,op=button.dataset.op,action=button.dataset.action;if(digit!==undefined){if(replace){value=digit==='.'?'0.':digit;replace=false}else if(digit!=='.'||!value.includes('.'))value=value==='0'&&digit!=='.'?digit:value+digit;show();return}if(action==='clear'){value='0';stored=null;operator=null;replace=true}else if(action==='clear-entry'){value='0';replace=true}else if(action==='sign'){if(value!=='0')value=String(-Number(value))}else if(action==='percent'){value=String(Number(value)/100)}else if(action==='equals'&&operator){const result=compute(stored,Number(value),operator);value=Number.isFinite(result)?String(Number(result.toPrecision(12))):'Error';stored=null;operator=null;replace=true}else if(op){if(operator&&!replace){const result=compute(stored,Number(value),operator);value=Number.isFinite(result)?String(Number(result.toPrecision(12))):'Error'}stored=Number(value);operator=op;replace=true}show()}document.querySelector('.keys').addEventListener('click',e=>{const b=e.target.closest('button');if(b)press(b)});document.addEventListener('keydown',e=>{if(/^\d$/.test(e.key)||e.key==='.')press({dataset:{digit:e.key}});else if(['+','-','*','/'].includes(e.key))press({dataset:{op:e.key}});else if(e.key==='Enter'||e.key==='=')press({dataset:{action:'equals'}});else if(e.key==='Escape')press({dataset:{action:'clear'}});else if(e.key==='Backspace')press({dataset:{action:'clear-entry'}})});})();
</script></body></html>`;

/** A request to make one of the built-in games, not just a mention of it. */
function requestedGame(text: string) {
  if (!/^(?:can you |please )?(?:build|create|make|generate|code|give me an?)\b/i.test(text.trim()) || text.length > 120) return null;
  // Only HTML games exist, so don't hand one to someone asking for another language or a prompt.
  if (/\b(?:python|java|c\+\+|c#|lua|rust|swift|kotlin|unity|godot|scratch|prompt)(?![\w+#])/i.test(text)) return null;
  return GAMES.find(game => game.match.test(text)) ?? null;
}

/** Requests a connector can answer directly. */
function connectorCall(text: string): [string, Record<string, string>] | null {
  const clean = text.trim().replace(/[’]/g, "'").replace(/[?.! ]+$/, "");
  const place = clean.match(/^(?:what(?:'s| is) the |how(?:'s| is) the |check the |get the )?(?:weather|forecast)(?: like)? (?:in|for|at) ([\p{L} .',-]{2,60}?)(?: today| right now| now)?$/iu)?.[1];
  if (place) return ["get_weather", { place }];
  const word = clean.match(/^(?:define|what(?:'s| is) the (?:definition|meaning) of|what does) (?:the word )?["']?([a-z][a-z'-]{1,39}?)["']?(?: mean)?$/i);
  if (word && (!/^what does/i.test(clean) || / mean$/i.test(clean))) return ["define_word", { word: word[1] }];
  const repo = clean.match(/\b(?:github|repo(?:sitory)?)\b[^\n]{0,30}?\b([\w-]{1,39}\/[\w.-]{1,100})$/i)?.[1];
  if (repo) return ["github_repo", { repo }];
  return null;
}

function searchQuery(text: string): string {
  if (/\b(?:countries|nations|states)\b/i.test(text) && /\bafrica\b/i.test(text)) {
    return "List of sovereign states and dependent territories in Africa";
  }
  const clean = text.replace(/\s+/g, " ").trim();
  // Search for the subject, not the instruction to search.
  const subject = clean.replace(/^(?:please |can you |could you )?(?:search(?: the web| online)?(?: for| up| about)?|look up|google|research|find (?:sources|information) (?:on|for|about))\s+/i, "");
  return (subject || clean).slice(0, 500);
}

function summarizePage(userText: string, raw: string): string {
  const lines = raw.split("\n");
  const citation = raw.match(/^\[(\d+)\]\s+/m)?.[1];
  const title = (lines[0] ?? "").replace(/^\[\d+\]\s+/, "").trim() || "the page I opened";
  const bodyLines = lines.slice(2).join("\n").split(/\n\nLinks on this page:/i)[0];
  const sentences = bodyLines.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map(s => s.trim()).filter(s => s.length > 35) ?? [];
  const queryTerms = [...new Set(tokens(userText))];
  const ranked = sentences.map((sentence, index) => {
    const normalized = sentence.toLocaleLowerCase();
    const score = queryTerms.reduce((sum, term) => sum + (normalized.includes(term) ? 1 : 0), 0);
    return { sentence, index, score };
  });
  const relevant = ranked.filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 3);
  const chosen = (relevant.length ? relevant : ranked.slice(0, 2)).sort((a, b) => a.index - b.index).map(item => item.sentence);
  if (!chosen.length) return `I opened “${title}”, but couldn’t extract readable text. The source card below has the page details${citation ? ` [${citation}]` : ""}.`;
  return `I found “${title}”. ${chosen.join(" ")}${citation ? ` [${citation}]` : ""}`;
}

function summarizeToolResult(userText: string, result: Extract<ChatMessage, { role: "tool" }>): string {
  const raw = result.content.trim();
  if (result.name === "run_python") {
    const exitCode = raw.match(/^Exit code:\s*(-?\d+)/mi)?.[1];
    const stdout = raw.match(/stdout:\s*([\s\S]*?)(?:\n(?:stderr|exit code):|$)/i)?.[1]?.trim();
    const stderr = raw.match(/stderr:\s*([\s\S]*)$/i)?.[1]?.trim();
    if (/Timed out after/i.test(raw)) return "The Python calculation timed out. No result was produced.";
    if (/^Error:/i.test(raw)) return `The Python tool failed: ${raw.replace(/^Error:\s*/i, "").slice(0, 240)} No result was produced.`;
    if (exitCode !== undefined && Number(exitCode) !== 0) {
      if (/python3?: not found|exec: python3?: not found|ENOENT/i.test(stderr ?? raw)) {
        return "I couldn't run that calculation because Python isn't installed in this deployment. No result was produced.";
      }
      return `The Python run failed with exit code ${exitCode}. No result was produced${stderr ? `; error: ${stderr.slice(0, 240)}` : ""}.`;
    }
    if (exitCode === undefined || Number(exitCode) !== 0) return "I couldn't confirm that Python completed successfully, so I don't have a result to report.";
    if (!stdout) return "Python finished without printing a result, so I don't have a value to report.";
    if (programToRun(userText)) return `\`\`\`\n${stdout}\n\`\`\``;
    return `${stdout}\n\nPython completed successfully.`;
  }
  if (result.name === "write_file") {
    const filename = raw.match(/^Saved\s+([^\s]+)\s+\(/i)?.[1];
    if (filename && isSnakeGameBuildRequest(userText) && filename.toLowerCase() === "snake-game.html") {
      return `I created ${filename} and attached it below. It is a self-contained Snake game that works offline with keyboard and touch controls.`;
    }
    if (filename && isCalculatorBuildRequest(userText) && filename.toLowerCase().endsWith(".html")) {
      return `I created ${filename} and attached it below. It is a self-contained four-function calculator that works offline in a browser.`;
    }
    if (filename && GAMES.some(game => game.filename === filename.toLowerCase())) {
      return `I created ${filename} and attached it below. Open it in a browser to play; it works offline.`;
    }
    if (filename) return `I created ${filename} and attached it below.`;
    return `I couldn't create the file${raw ? `: ${raw.replace(/^Error:\s*/i, "")}` : "."}`;
  }
  if (["get_weather", "define_word", "github_repo"].includes(result.name ?? "")) return raw.replace(/^Error:\s*/, "");
  if (result.name === "read_url") {
    if (raw.startsWith("Error:")) return `I couldn’t read the page: ${raw.slice(6).trim()} The source card below has the search result.`;
    return summarizePage(userText, raw);
  }
  if (result.name === "web_search") {
    const found = [...raw.matchAll(/^\[(\d+)\] (.+)\n {4}\S+\n {4}(.*)$/gm)].slice(0, 4);
    if (found.length) {
      const list = found.map(([, index, title, snippet]) => `- **${title}**${snippet ? `: ${snippet.slice(0, 220)}` : ""} [${index}]`).join("\n");
      return `Here's what the search turned up:\n\n${list}\n\nThese are previews from the search results; I haven't checked the full pages.`;
    }
    return raw || "The search returned no usable results.";
  }
  return raw || "The local tool returned no text.";
}

function titleFor(text: string): string {
  const original = text.match(/Conversation starts with:\s*"([\s\S]*?)"/i)?.[1] ?? text;
  const clean = original.replace(/https?:\/\/\S+/g, "").replace(/[\r\n]+/g, " ").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
  return clean.split(" ").slice(0, 6).join(" ").replace(/\b\p{L}/gu, letter => letter.toUpperCase()).slice(0, 80) || "New Conversation";
}

function depthFor(text: string): "instant" | "extended" {
  if (isDateQuestion(text) || isTimeQuestion(text)) return "instant";
  return /\b(build|create|make|generate|research|compare|analy[sz]e|write|draft|report|spreadsheet|budget|summari[sz]e|plan|find|look up|search|collect|review|fix|debug|code|chart|file|download|current|today|news|price|cite|sources)\b/i.test(text) || text.length > 320
    ? "extended"
    : "instant";
}

function complete(options: RequestOptions): ChatResult {
  const result = completeUnstyled(options);
  // Only the chat persona takes a tone; titles, routing and checks must stay exact.
  const internal = options.messages.some(message => message.role === "system" && !message.content.startsWith("You are Avalon,"));
  const asked = options.messages.filter(message => message.role === "user").map(message => message.content ?? "");
  // Tone applies to chat replies only, and not to the reply that sets it.
  if (internal || options.responseFormat || !result.content || styleRequest(asked[asked.length - 1] ?? "")) return result;
  return { ...result, content: inStyle(result.content, asked) };
}

function completeUnstyled(options: RequestOptions): ChatResult {
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const system = (options.messages.find(message => message.role === "system")?.content ?? "").toLowerCase();
  const userText = lastUser(options.messages);
  if (system.includes("title")) return { content: titleFor(userText), toolCalls: [] };
  if (system.includes("route requests") || options.responseFormat) return { content: JSON.stringify({ depth: depthFor(userText) }), toolCalls: [] };
  if (system.includes("verify answers") || system.includes("independent verifier")) {
    return {
      content: JSON.stringify({
        verdict: "revise",
        issues: [{ kind: "completeness", detail: "Ava 0.05 beta has no independent language-model verifier; this answer was not independently checked." }],
        revised_answer: null,
      }),
      toolCalls: [],
    };
  }

  const greeting = greetingReply(userText);
  if (greeting) return { content: greeting, toolCalls: [] };

  const versionReply = versionQuestionReply(userText);
  if (versionReply) return { content: versionReply, toolCalls: [] };

  const ageReply = ageQuestionReply(userText);
  if (ageReply) return { content: ageReply, toolCalls: [] };

  if (JOKE_REQUEST.test(userText.trim())) {
    // Move on one joke for each request already in this chat, so "another joke" is a new one.
    const earlier = options.messages.filter(message => message.role === "user" && JOKE_REQUEST.test((message.content ?? "").trim())).length - 1;
    return { content: JOKES[Math.max(0, earlier) % JOKES.length], toolCalls: [] };
  }

  const asksTime = isTimeQuestion(userText);
  if (asksTime || isDateQuestion(userText)) {
    let timeZone = "UTC";
    if (options.timeZone) {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: options.timeZone }).format(new Date());
        timeZone = options.timeZone;
      } catch {
        // Ignore invalid client-supplied zones and keep the explicit UTC fallback.
      }
    }
    if (asksTime) {
      const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone, timeZoneName: "short" }).format(new Date());
      return { content: `It's ${time}.`, toolCalls: [] };
    }
    const date = new Intl.DateTimeFormat("en-US", {
      weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone,
    }).format(new Date());
    const zoneLabel = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
      .formatToParts(new Date()).find(part => part.type === "timeZoneName")?.value ?? timeZone;
    return { content: `Today is ${date} (${zoneLabel}).`, toolCalls: [] };
  }

  const toolReply = lastTool(options.messages);
  if (toolReply) {
    if (toolReply.name === "web_search" && allowedTool(options, "read_url")) {
      // Google News links are redirect pages with no article text, so skip them.
      const firstUrl = [...toolReply.content.matchAll(/(?:^|\n)\s*(https?:\/\/[^\s]+)/g)]
        .map(found => found[1]).find(url => !url.startsWith("https://news.google.com/"));
      if (firstUrl) return { content: "", toolCalls: [callTool("read_url", { url: firstUrl })] };
    }
    return { content: summarizeToolResult(userText, toolReply), toolCalls: [] };
  }

  if (isSnakeGameBuildRequest(userText)) {
    if (allowedTool(options, "write_file")) {
      return { content: "", toolCalls: [callTool("write_file", { filename: "snake-game.html", content: SNAKE_GAME_HTML })] };
    }
    return { content: "I can make the Snake game, but file creation isn't available in this run, so I couldn't attach it.", toolCalls: [] };
  }

  if (isCalculatorBuildRequest(userText)) {
    if (allowedTool(options, "write_file")) {
      return { content: "", toolCalls: [callTool("write_file", { filename: "calculator.html", content: CALCULATOR_HTML })] };
    }
    return { content: "I can do arithmetic, but file creation isn't available in this run, so I couldn't build a downloadable calculator.", toolCalls: [] };
  }

  const game = requestedGame(userText);
  if (game) {
    if (allowedTool(options, "write_file")) {
      return { content: "", toolCalls: [callTool("write_file", { filename: game.filename, content: game.html })] };
    }
    return { content: `I can make a ${game.name} game, but file creation isn't available in this run, so I couldn't attach it.`, toolCalls: [] };
  }
  if (/^(?:can you )?(?:build|create|make) (?:me )?a (?:video )?game[?.! ]*$/i.test(userText.trim())) return { content: GAME_LIST, toolCalls: [] };

  const style = styleRequest(userText);
  if (style) return { content: STYLE_REPLY[style], toolCalls: [] };
  const assisted = solveDebug(userText) ?? solvePrompt(userText);
  if (assisted) return { content: assisted, toolCalls: [] };

  // "What does this Python program print?": run it in the sandbox rather than guessing.
  const program = options.toolChoice !== "none" && allowedTool(options, "run_python") ? programToRun(userText) : null;
  if (program) return { content: "", toolCalls: [callTool("run_python", { code: program })] };

  // Ported from the uploaded Ava 0.05 brain: independently solve short, bounded
  // multi-part requests with the existing deterministic skill modules.
  const multipleSkillAnswers = answerMultipleSkillParts(userText);
  if (multipleSkillAnswers) return { content: multipleSkillAnswers, toolCalls: [] };

  // Deterministic offline skills (exact math, reading comprehension, English, Python library).
  const skill = answerWithSkills(userText);
  if (skill) return { content: skill.answer, toolCalls: [] };

  const extra = solveGameBasics(userText) ?? solveExtras(userText);
  if (extra) return { content: extra, toolCalls: [] };

  const simpleMath = simpleMathAnswer(userText);
  if (simpleMath) return { content: simpleMath, toolCalls: [] };

  const cashChange = cashChangeAnswer(userText);
  if (cashChange) return { content: cashChange, toolCalls: [] };

  const connector = connectorCall(userText);
  if (connector && allowedTool(options, connector[0])) {
    return { content: "", toolCalls: [callTool(...connector)] };
  }

  if (options.toolChoice !== "none") {
    const calculation = allowedTool(options, "run_python") ? mathTool(userText) : null;
    if (calculation) return { content: "", toolCalls: [calculation] };
    if (allowedTool(options, "web_search") && isSearchRequest(userText)) {
      return { content: "", toolCalls: [callTool("web_search", { query: searchQuery(userText), max_results: "5" })] };
    }
  }

  const match = retrieve(userText);
  if (match && match.score >= 0.28) return { content: match.example.answer, toolCalls: [] };
  return {
    content: "I’m Ava 0.05 beta, Avalon’s provider-free deterministic brain. I don’t have enough matching training data or a supported skill to answer that reliably yet. Try a math question, a unit conversion, or ask “what can you do”.",
    toolCalls: [],
  };
}

/** Offline completion using Ava 0.05's deterministic brain and its local retrieval component. */
export async function chat(options: RequestOptions): Promise<ChatResult> {
  const result = complete(options);
  return {
    ...result,
    usage: {
      prompt_tokens: options.messages.reduce((sum, message) => sum + tokens(message.content ?? "").length, 0),
      completion_tokens: tokens(result.content).length,
    },
  };
}

/** Stream the local model's response in short deterministic chunks. */
export async function streamChat(
  options: RequestOptions,
  onDelta: (text: string) => void,
): Promise<ChatResult> {
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const result = complete(options);
  if (result.content) {
    const parts = result.content.match(/\S+\s*/g) ?? [result.content];
    for (const part of parts) {
      if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      onDelta(part);
    }
  }
  return result;
}
