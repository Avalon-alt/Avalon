import { DEFINITIONS, DOUBLE_CONSONANT, IRREGULAR_PARTICIPLE, IRREGULAR_PAST, IRREGULAR_PLURAL, OPPOSITES, SYNONYMS } from "./lexicon.js";

const VOWELS = "aeiou";
const isVowel = (c: string | undefined) => !!c && VOWELS.includes(c);

export function pluralize(word: string): string {
  const w = word.toLowerCase();
  const irregular = IRREGULAR_PLURAL[w];
  if (irregular) return irregular;
  if (/[aeiou]z$/.test(w)) return `${w}zes`;
  if (/(s|x|z|ch|sh)$/.test(w)) return `${w}es`;
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  return `${w}s`;
}

function regularEd(w: string): string {
  if (w.endsWith("e")) return `${w}d`;
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ied`;
  const cvc = w.length >= 3 && w.length <= 4 && !isVowel(w[w.length - 1]) && !"wxy".includes(w[w.length - 1]) && isVowel(w[w.length - 2]) && !isVowel(w[w.length - 3]);
  if (cvc || DOUBLE_CONSONANT.has(w)) return `${w}${w[w.length - 1]}ed`;
  return `${w}ed`;
}
export const pastTense = (word: string) => IRREGULAR_PAST[word.toLowerCase()] ?? regularEd(word.toLowerCase());
export const pastParticiple = (word: string) => IRREGULAR_PARTICIPLE[word.toLowerCase()] ?? IRREGULAR_PAST[word.toLowerCase()] ?? regularEd(word.toLowerCase());

const word = String.raw`['‘’"]?([A-Za-z][A-Za-z-]*)['‘’"]?`;

/* ---------- grammar ---------- */
const VERB_BASE = (v: string) => ({ goes: "go", does: "do", has: "have", is: "are", was: "were" } as Record<string, string>)[v.toLowerCase()] ?? v.replace(/(?:es)$/, m => (/(?:sh|ch|ss|x|z)es$/.test(v) ? "" : "e")).replace(/s$/, "");
const SUBJECT = { him: "He", her: "She", them: "They" } as Record<string, string>;
const UNCOUNTABLE_S = new Set(["news", "mathematics", "physics", "economics", "politics", "progress", "success", "business", "stress", "access", "happiness"]);
const PREDICATE = "going|late|coming|not|here|ready|too|always|about|being|doing|just|still|never|so|very|all|both|really|welcome|right|wrong|going|leaving|making|taking|looking|trying|getting|having|the best|a\\b|an\\b";

export function correctGrammar(sentence: string): string | null {
  let s = sentence.trim();
  const original = s;
  const rules: [RegExp, string | ((...m: string[]) => string)][] = [
    [/\b(Between|between) you and I\b/g, "$1 you and me"],
    [/\b(Between|between) (him|her|them) and I\b/g, "$1 $2 and me"],
    [/^Me and (him|her|them) (\w+)/i, (_, p, v) => `${SUBJECT[p.toLowerCase()]} and I ${VERB_BASE(v)}`],
    [/^Me and (\w+) (\w+)/i, (_, n, v) => `${n[0].toUpperCase()}${n.slice(1)} and I ${VERB_BASE(v)}`],
    [/^(Him|Her|Them) and I (\w+)/i, (_, p, v) => `${SUBJECT[p.toLowerCase()]} and I ${VERB_BASE(v)}`],
    [/\b(Neither|Either|Each) of (the|these|those|my|your|our|his|her|their) ([\w ]+?) (are|were|have)\b/g, (_, a, b, c, v) => `${a} of ${b} ${c} ${({ are: "is", were: "was", have: "has" } as Record<string, string>)[v]}`],
    [/\b(he|she|it|He|She|It) don't\b/g, "$1 doesn't"],
    [/\b(He|She|It|he|she|it) ain't\b/g, "$1 isn't"],
    [/\b(Their|their) (?=(?:is|are|was|were|isn't|aren't|wasn't|weren't)\b)/g, (_, w) => `${w[0] === "T" ? "There" : "there"} `],
    [new RegExp(String.raw`\b(Their|their|There|there) (?=(?:${PREDICATE})\b)`, "g"), (_, w) => `${w[0] === "T" ? "They're" : "they're"} `],
    [new RegExp(String.raw`\b(Your|your) (?=(?:${PREDICATE.replace("the best|", "the best|welcome|")})\b)`, "g"), (_, w) => `${w[0] === "Y" ? "You're" : "you're"} `],
    [/\b(Its|its) (?=(?:a|an|been|not|time|raining|going|so|very|too|my|ok|okay|just|still|always|never|getting|being|only|really|true|late|here|there)\b)/g, (_, w) => `${w[0] === "I" ? "It's" : "it's"} `],
    [/\b(could|would|should|must|might) of\b/gi, "$1 have"],
    [/\b(Less|less) (?!than\b)(\w+s|people|children|men|women|feet|teeth|mice|geese)\b/g, (m, l, n) => (UNCOUNTABLE_S.has(n.toLowerCase()) ? m : `${l === "Less" ? "Fewer" : "fewer"} ${n}`)],
    [/\b(\w+er|more|less|rather|other|fewer) then\b/gi, "$1 than"],
    [/\balot\b/gi, "a lot"],
    [/\birregardless\b/gi, "regardless"],
    [/\bme and I\b/gi, "I"],
    [/\b(I|we|you|they) was\b/g, (_, p) => `${p} ${p === "I" ? "was" : "were"}`],
    [/\b(He|She|It|he|she|it) (have|do|go)\b(?! to)/g, (_, p, v) => `${p} ${({ have: "has", do: "does", go: "goes" } as Record<string, string>)[v]}`],
    [/\bI seen\b/g, "I saw"], [/\bI done\b/g, "I did"],
    [/\b(\w+) and me (are|were|will|went|go)\b/gi, (_, n, v) => `${n} and I ${v}`],
    [/(^|\. )i\b/g, "$1I"], [/\bi\b/g, "I"],
  ];
  for (const [re, rep] of rules) s = s.replace(re, rep as never);
  if (s === original) return null;
  return /^[a-z]/.test(s) ? s[0].toUpperCase() + s.slice(1) : s;
}

/* ---------- choose the correct word ---------- */
const lc = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'");
export function chooseWord(sentence: string, options: string[]): string | null {
  const idx = sentence.indexOf("___");
  if (idx < 0 || !options.length) return null;
  const before = sentence.slice(0, idx).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const after = sentence.slice(idx + 3).trim().toLowerCase().replace(/^[,.!?]+\s*/, "").split(/\s+/).filter(Boolean);
  const next = (after[0] ?? "").replace(/[^a-z']/g, ""), prev = before[before.length - 1] ?? "";
  const atEnd = /^[\s.,!?]*$/.test(sentence.slice(idx + 3)) || /^[\s]*[.,!?]/.test(sentence.slice(idx + 3));
  const pick = (target: string) => options.find(o => lc(o) === target) ?? null;
  const has = (...ws: string[]) => ws.every(w => options.some(o => lc(o) === w));
  const capitalize = (o: string | null) => o;
  const sentenceInitial = before.length === 0;
  const ADJ = "much|many|late|early|big|small|hot|cold|fast|slow|far|long|short|tired|tall|heavy|good|bad|young|old|hard|easy|loud|quiet|expensive|cheap|soon|difficult|careful";
  const PRED = new RegExp(`^(${PREDICATE})$`);

  if (has("their", "there", "they're")) {
    if (PRED.test(next) || /^(so|not|being|my)$/.test(next) && next !== "my") return capitalize(pick("they're"));
    if (/^(is|are|was|were|will|once|seems|exists?|has|have|must|might|should|could)$/.test(next) && (sentenceInitial || /^(is|are)$/.test(prev) === false)) return pick("there");
    if (/^(over|at|in)$/.test(next) && !sentenceInitial) return pick("there");
    if (/^(go|over|from|is|are|was|were|out|in|up|down|back)$/.test(prev) || atEnd) return pick("there");
    return pick("their");
  }
  if (has("your", "you're")) return pick(PRED.test(next) || /^(the|welcome)$/.test(next) && (prev === "" || /^(that|if|when|because|think|know|say|hope|glad)$/.test(prev)) ? "you're" : "your");
  if (has("its", "it's")) return pick(/^(own)$/.test(next) ? "its" : PRED.test(next) || /^(a|an|been|time|raining|my|ok|okay|only|true|there|here|me|the)$/.test(next) && !/^(of|by|on|in|with)$/.test(prev) ? "it's" : "its");
  if (has("to", "too", "two")) {
    if (new RegExp(`^(${ADJ})$`).test(next)) return pick("too");
    if (/^(or|of|years|hours|days|people|cats|dogs|apples|times|minutes|weeks|months|kinds|ways|more)$/.test(next) && !/^(go|going|went|come|back|way|up|down)$/.test(prev)) return pick(/^(or|of)$/.test(next) ? "two" : "two");
    if (atEnd || /^(also|as well)$/.test(next)) return pick("too");
    return pick("to");
  }
  if (has("then", "than")) return pick(/(er|more|less|fewer|rather|other|better|worse)$/.test(prev) ? "than" : "then");
  if (has("affect", "effect")) return /^(the|an|a|no|side|positive|negative|little|great|any|this|that|big|lasting)$/.test(prev) ? pick("effect") : /^(to|will|would|can|could|may|might|not|does|did|don't|doesn't|didn't|must|should)$/.test(prev) ? pick("affect") : null;
  if (has("who's", "whose")) return pick(/^(is|has|going|been|the|a|coming|there)$/.test(next) && !/^(car|coat|book)$/.test(next) ? "who's" : "whose");
  if (has("some", "sum", "sun")) return pick(prev === "the" && /^(of|is)$/.test(next) ? "sum" : /^(is|was|rose|set|shone|shines|shining)$/.test(next) || /^(the|a)$/.test(prev) && /^(is|was|rose|set|shone|shines|shining)$/.test(next) ? "sun" : "some");
  if (has("across", "a cross") || has("across", "acros")) return pick("across");
  // The pairs below are only answered on a clear cue; otherwise Ava abstains rather than guessing.
  const cue = (re: RegExp, word: string, other: string, otherRe: RegExp) => (re.test(prev) ? pick(word) : otherRe.test(prev) ? pick(other) : null);
  if (has("lose", "loose")) return cue(/^(to|will|might|can|could|would|may|must|not|never|don't|didn't|won't|and)$/, "lose", "loose", /^(a|the|is|are|was|too|very|so|come|came|got|get|gets|hang|hung|cut|work|worked)$/);
  if (has("accept", "except")) return /^(for|that|when|if|in|on|me|him|her|them|us)$/.test(next) ? pick("except") : cue(/^(to|will|can|would|please|not|gladly|i|we|they|you|did|do|don't|must|should|could)$/, "accept", "except", /^(everyone|everybody|all|nobody|nothing|everything|anyone)$/);
  if (has("principal", "principle")) return /^(of|behind|is)$/.test(next) && !/^(the|our|school|vice)$/.test(prev) ? pick("principle") : /^(the|our|school|vice|a)$/.test(prev) ? pick("principal") : /^(moral|basic|guiding|first|core|key)$/.test(prev) ? pick("principle") : null;
  if (has("break", "brake")) return /^(pedal|pads?|fluid|lever|light)$/.test(next) ? pick("brake") : /^(a|the|to|will|can|take|did|don't|not|never|please)$/.test(prev) && !/^(pedal|pads?|fluid|lever|light)$/.test(next) ? pick("break") : null;
  if (has("whether", "weather")) return /^(wonder|wonders|ask|asked|decide|decided|know|see|check|unsure|sure|question|determine|doubt|about|if)$/.test(prev) || /^(or|to)$/.test(next) ? pick("whether") : /^(the|nice|bad|good|cold|hot|warm|stormy|sunny|rainy|today's|this)$/.test(prev) || /^(is|was|forecast|report|today|tomorrow|outside|here|will|has|looks|turned)$/.test(next) ? pick("weather") : null;
  return null;
}

/* ---------- entry point ---------- */
export function solveEnglish(raw: string): string | null {
  const text = raw.trim();
  let m = text.match(new RegExp(String.raw`^(?:what(?:'s| is) )?(?:write )?(?:the )?plural of (?:the word )?${word}\??\.?$`, "i")) ?? text.match(new RegExp(String.raw`^write (?:the )?plural of (?:the word )?${word}\.?$`, "i"));
  if (m) return pluralize(m[1]);
  m = text.match(new RegExp(String.raw`^(?:what(?:'s| is) |write |give )?(?:me )?(?:the )?(past participle)(?: form)? of (?:the verb )?${word}\??\.?$`, "i"));
  if (m) return pastParticiple(m[2]);
  m = text.match(new RegExp(String.raw`^(?:what(?:'s| is) |write |give )?(?:me )?(?:the )?past tense(?: form)? of (?:the verb )?${word}\??\.?$`, "i"));
  if (m) return pastTense(m[1]);
  m = text.match(new RegExp(String.raw`^(?:what(?:'s| is) |give (?:me )?|write )?(?:an? |the )?(opposite|antonym) (?:of|for) ${word}\??\.?$`, "i"));
  if (m) return OPPOSITES[m[2].toLowerCase()] ?? null;
  m = text.match(new RegExp(String.raw`^(?:what(?:'s| is) |give (?:me )?|write |name )?(?:an? |the )?synonym (?:of|for) ${word}\??\.?$`, "i"));
  if (m) return SYNONYMS[m[1].toLowerCase()]?.[0] ?? null;
  m = text.match(new RegExp(String.raw`^(?:define|what does) (?:the word )?${word}(?: mean)?\??\.?$`, "i")) ?? text.match(new RegExp(String.raw`^what(?:'s| is) the (?:meaning|definition) of (?:the word )?${word}\??\.?$`, "i"));
  if (m) return DEFINITIONS[m[1].toLowerCase()] ?? null;
  m = text.match(new RegExp(String.raw`^which letter does (?:the word )?${word} start with\??\.?$`, "i"));
  if (m) return m[1][0].toUpperCase();
  m = text.match(/^correct (?:the|this) grammar:?\s*["“'‘]?([\s\S]+?)["”'’]?\s*$/i) ?? text.match(/^(?:fix|correct) (?:the|this) (?:grammar|sentence)[^:]*:\s*["“]?([\s\S]+?)["”]?\s*$/i);
  if (m) return correctGrammar(m[1]);
  m = text.match(/^choose the correct word:\s*([\s\S]*?)\n\s*options:\s*(.+)$/i);
  if (m) return chooseWord(m[1], m[2].split(",").map(o => o.trim()).filter(Boolean));

  // Small text tools
  m = text.match(/^how many (letters|vowels|consonants) (?:are )?in (?:the word )?["'‘“]?([A-Za-z]+)["'’”]?\??$/i);
  if (m) {
    const w = m[2].toLowerCase();
    return String(m[1].toLowerCase() === "letters" ? w.length : [...w].filter(c => (m![1].toLowerCase() === "vowels") === isVowel(c)).length);
  }
  m = text.match(/^(?:reverse|spell backwards?) (?:the word )?["'‘“]?([^"'’”]+?)["'’”]?\.?$/i);
  if (m) return [...m[1]].reverse().join("");
  m = text.match(/^how many words (?:are )?in (?:this sentence:?\s*)?["“]([^"”]+)["”]\??$/i);
  if (m) return String(m[1].trim().split(/\s+/).length);
  return null;
}
