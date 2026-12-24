/**
 * Everyday offline skills. Every pattern is anchored to the whole request, so a
 * longer or different question falls through instead of getting a near-match.
 */

// Hand-written general knowledge, not retrieved from a source and not cited.
const CONCEPTS: Record<string, string> = {
  photosynthesis: "Photosynthesis is how plants, algae and some bacteria use light energy to turn carbon dioxide and water into sugar. Plants release oxygen as they do it.",
  gravity: "Gravity is the attraction between things that have mass. Earth's gravity pulls objects toward the ground and keeps the Moon in orbit.",
  evaporation: "Evaporation is a liquid turning into gas at its surface, which can happen well below its boiling point.",
  "prime number": "A prime number is a whole number greater than 1 whose only positive divisors are 1 and itself, such as 2, 3, 5 or 7.",
  atom: "An atom is the smallest unit of a chemical element. It has a nucleus of protons and usually neutrons, surrounded by electrons.",
  fraction: "A fraction represents part of a whole, written as a numerator over a nonzero denominator, such as 3/4.",
  noun: "A noun is a word that names a person, place, thing or idea.",
  verb: "A verb is a word that expresses an action or a state of being.",
  adjective: "An adjective is a word that describes a noun or pronoun.",
  algorithm: "An algorithm is a finite sequence of clear steps for solving a problem or completing a task.",
};

const UNIT_FACTS: Record<string, string> = {
  "ounces in a pound": "There are 16 ounces in a pound.",
  "inches in a foot": "There are 12 inches in a foot.",
  "feet in a mile": "There are 5,280 feet in a mile.",
  "days in a leap year": "A leap year has 366 days.",
  "seconds in an hour": "There are 3,600 seconds in an hour.",
  "minutes in a day": "There are 1,440 minutes in a day.",
  "cups in a gallon": "There are 16 cups in a US gallon.",
};

// pi to 100 decimal places.
const PI_100 = "3.1415926535897932384626433832795028841971693993751058209749445923078164062862089986280348253421170679";

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const round = (value: number) => String(Number(value.toFixed(2)));
const ASK = String.raw`^(?:(?:what is|what's|calculate|find|convert) )?`;
const match = (text: string, pattern: string) => text.match(new RegExp(ASK + pattern + "$"));

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

function factorsOf(n: number) {
  const low: number[] = [];
  const high: number[] = [];
  for (let i = 1; i * i <= n; i++) {
    if (n % i) continue;
    low.push(i);
    if (i !== n / i) high.unshift(n / i);
  }
  return [...low, ...high];
}

function solveMoneyShapesAndNumbers(lower: string): string | null {
  const interest = match(lower, String.raw`(?:the )?(simple |compound )?interest (?:on )?\$?${NUM} (?:at )?${NUM}%(?: (?:per year|annually|a year))? (?:for|over) ${NUM} years?`)
    ?? match(lower, String.raw`\$?${NUM} at ${NUM}% (simple |compound )interest (?:for|over) ${NUM} years?`);
  if (interest) {
    const inline = /interest (?:for|over)/.test(interest[0]);
    const kind = (inline ? interest[3] : interest[1])?.trim();
    const [principal, rate, years] = (inline ? [interest[1], interest[2], interest[4]] : [interest[2], interest[3], interest[4]]).map(Number);
    if (principal <= 1e12 && rate <= 100 && years <= 100) {
      const simple = principal * (1 + (rate / 100) * years);
      const compound = principal * (1 + rate / 100) ** years;
      const line = (total: number) => `Interest: $${(total - principal).toFixed(2)}. Total: $${total.toFixed(2)}`;
      if (kind === "simple") return `${line(simple)}.`;
      if (kind === "compound") return `${line(compound)} (compounded once a year).`;
      // The question didn't say which kind, so give both rather than pick one.
      return `Simple interest - ${line(simple)}. Compounded once a year - ${line(compound)}.`;
    }
  }

  const off = match(lower, String.raw`${NUM}% off (?:of )?(\$)?${NUM}`);
  if (off && Number(off[1]) <= 100) {
    const price = Number(off[3]);
    const saved = (price * Number(off[1])) / 100;
    const money = (value: number) => (off[2] ? `$${value.toFixed(2)}` : round(value));
    return `${money(price - saved)} (you save ${money(saved)}).`;
  }

  const factors = match(lower, String.raw`(?:(?:what are|list) )?(?:all )?(?:the )?factors of (\d{1,9})`);
  if (factors && Number(factors[1]) > 0) return `The factors of ${factors[1]} are ${factorsOf(Number(factors[1])).join(", ")}.`;

  const rounding = match(lower, String.raw`round (-?)${NUM} to (\d) decimal places?`);
  if (rounding && rounding[2].length <= 15) {
    const places = Number(rounding[3]);
    // Shifting the exponent in text avoids binary rounding surprises such as 1.005.
    const value = Number(`${Math.round(Number(`${rounding[2]}e${places}`))}e-${places}`);
    return `${rounding[1]}${value.toFixed(places)}`;
  }

  const temperature = match(lower, String.raw`(-?\d+(?:\.\d+)?) ?(?:°|degrees? )?(f|fahrenheit|c|celsius) (?:to|in|into) (?:degrees )?°?(f|fahrenheit|c|celsius)`);
  if (temperature && temperature[2][0] !== temperature[3][0]) {
    const value = Number(temperature[1]);
    const toC = temperature[3][0] === "c";
    return `${temperature[1]}°${toC ? "F" : "C"} = ${round(toC ? ((value - 32) * 5) / 9 : (value * 9) / 5 + 32)}°${toC ? "C" : "F"}.`;
  }

  const share = match(lower, String.raw`(\d{1,9}) ?/ ?(\d{1,9}) (?:as|to|in) (?:a )?(percent|percentage|decimal)`);
  if (share && Number(share[2]) > 0) {
    const value = Number(share[1]) / Number(share[2]);
    return share[3] === "decimal"
      ? `${share[1]}/${share[2]} = ${Number(value.toFixed(10))}`
      : `${share[1]}/${share[2]} = ${round(value * 100)}%`;
  }

  const decimal = match(lower, String.raw`(\d{1,6})?\.(\d{1,9}) (?:as|to|into) (?:a )?fraction`);
  if (decimal) {
    const bottom = 10 ** decimal[2].length;
    const top = Number(decimal[1] ?? 0) * bottom + Number(decimal[2]);
    const divisor = gcd(top, bottom);
    return `${decimal[1] ?? 0}.${decimal[2]} = ${top / divisor}/${bottom / divisor}`;
  }

  const scaled = match(lower, String.raw`(half of|double|triple) ${NUM}`);
  if (scaled) {
    const factor = scaled[1] === "half of" ? 0.5 : scaled[1] === "double" ? 2 : 3;
    return String(Number((Number(scaled[2]) * factor).toFixed(10)));
  }

  const rectangle = match(lower, String.raw`(?:the )?(area|perimeter) of a rectangle (?:(?:with|of) (?:sides )?)?${NUM} (?:by|x|and) ${NUM}`);
  if (rectangle) {
    const [a, b] = [Number(rectangle[2]), Number(rectangle[3])];
    return rectangle[1] === "area" ? `The area is ${round(a * b)} square units.` : `The perimeter is ${round(2 * (a + b))} units.`;
  }

  const square = match(lower, String.raw`(?:the )?(area|perimeter|volume) of a (square|cube) (?:with|of) (?:a )?(?:side|edge)(?: length)? (?:of )?${NUM}`);
  if (square) {
    const side = Number(square[3]);
    if (square[2] === "square" && square[1] === "area") return `The area is ${round(side ** 2)} square units.`;
    if (square[2] === "square" && square[1] === "perimeter") return `The perimeter is ${round(4 * side)} units.`;
    if (square[2] === "cube" && square[1] === "volume") return `The volume is ${round(side ** 3)} cubic units.`;
  }

  const triangle = match(lower, String.raw`(?:the )?area of a triangle (?:with )?(?:a )?base (?:of )?${NUM} (?:and )?(?:a )?height (?:of )?${NUM}`);
  if (triangle) return `The area is ${round((Number(triangle[1]) * Number(triangle[2])) / 2)} square units.`;

  return null;
}

export function solveEveryday(raw: string): string | null {
  const text = raw.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?.!]+$/, "");
  const lower = text.toLowerCase();

  if (/^what can you do$/.test(lower)) {
    return "I can do exact arithmetic and some algebra and calculus, answer supported reading and English questions, write common functions in Python and JavaScript, spot common bugs, make a few small HTML games, draft prompts, check the weather, define words, look up GitHub repositories, explain a few basic concepts, and search the web with sources when search is available. I can't hold an open-ended conversation or reason about anything outside those skills.";
  }

  if (/^(?:who|what) are you$|^what(?: is|'s) your name$/.test(lower)) {
    return "I'm Ava 0.05 beta, Avalon's deterministic assistant. I work from rules and local retrieval, with no outside AI service.";
  }

  const pi = lower.match(/^(?:(?:what is|what are|what's|name|say|tell me|list|give me|recite|show me) )?((?:all of |all the |all |the )?(?:(?:digits|numbers) (?:of|in) )?)(pi|pie)$/);
  // "pie" only counts when the wording cannot mean the food.
  if (pi && (pi[2] === "pi" || /digits|numbers|all of/.test(pi[1]))) {
    return `Pi's digits never end or repeat, so nobody can list all of them. To 100 decimal places it is ${PI_100}`;
  }

  const concept = lower.match(/^(?:what is|what's|define|explain) (?:an? )?([a-z ]+?)(?: simply| in simple terms)?$/)?.[1];
  if (concept && Object.hasOwn(CONCEPTS, concept)) return CONCEPTS[concept];

  const unit = lower.match(/^how many ([a-z ]+?)(?: are)?(?: there)? (in an? [a-z ]+)$/);
  const fact = unit ? `${unit[1]} ${unit[2]}` : "";
  if (Object.hasOwn(UNIT_FACTS, fact)) return UNIT_FACTS[fact];

  const tip = lower.match(new RegExp(String.raw`^(?:what is |what's |calculate )?(?:a )?${NUM}% tip (?:on|for) \$?${NUM}$`));
  if (tip) {
    const bill = Math.round(Number(tip[2]) * 100);
    const extra = Math.round((bill * Number(tip[1])) / 100);
    return `Tip: $${(extra / 100).toFixed(2)}. Total: $${((bill + extra) / 100).toFixed(2)}.`;
  }

  const circle = lower.match(new RegExp(String.raw`^(?:what is |what's |find |calculate )?(?:the )?(area|circumference) of a circle (?:with|of) (?:a )?radius (?:of )?${NUM}$`));
  if (circle) {
    const r = Number(circle[2]);
    const value = circle[1] === "area" ? Math.PI * r * r : 2 * Math.PI * r;
    return `The ${circle[1]} is about ${round(value)}${circle[1] === "area" ? " square units" : " units"}.`;
  }

  const speed = lower.match(new RegExp(String.raw`^an? (?:train|car|bus|plane|runner|cyclist) travels ${NUM} (miles|km|kilometers) in ${NUM} hours?[.,]? what is (?:its|their|the) (?:average )?speed$`));
  if (speed && Number(speed[3]) > 0) {
    return `${round(Number(speed[1]) / Number(speed[3]))} ${speed[2] === "miles" ? "miles" : "km"} per hour.`;
  }

  const count = lower.match(/^(?:if )?i have (\d{1,9}) ([a-z]+) and (?:i )?(buy|get|find|eat|lose|give away|sell) (\d{1,9})(?: more)?(?: ([a-z]+))?[.,]? how many(?: [a-z]+)? do i (?:have(?: now| left)?)$/);
  if (count && (!count[5] || count[5] === count[2])) {
    const gained = ["buy", "get", "find"].includes(count[3]);
    const total = Number(count[1]) + (gained ? 1 : -1) * Number(count[4]);
    if (total >= 0) return `You have ${total} ${total === 1 ? count[2].replace(/s$/, "") : count[2]}.`;
  }

  const letter = lower.match(/^how many (?:letter )?([a-z])(?:'s|s)? (?:are )?(?:there )?in (?:the word )?"?([a-z]+)"?$/);
  if (letter) {
    const count = letter[2].split(letter[1]).length - 1;
    return `"${letter[2]}" contains ${count} "${letter[1]}".`;
  }

  // Only single words or plain numbers: phrases would make the split ambiguous.
  const list = text.match(/^sort (?:these|this list|the following)(?: words| numbers)?(?: alphabetically)?: ?(.+)$/i)?.[1];
  if (list) {
    const items = list.split(",").map(item => item.trim());
    const numeric = items.every(item => /^-?\d+(?:\.\d+)?$/.test(item));
    if (items.length >= 2 && (numeric || items.every(item => /^[\p{L}'-]+$/u.test(item)))) {
      return items.sort(numeric ? (a, b) => Number(a) - Number(b) : (a, b) => a.localeCompare(b, "en")).join(", ");
    }
  }

  return solveMoneyShapesAndNumbers(lower);
}
