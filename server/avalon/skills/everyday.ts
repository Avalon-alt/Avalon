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

export function solveEveryday(raw: string): string | null {
  const text = raw.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?.!]+$/, "");
  const lower = text.toLowerCase();

  if (/^what can you do$/.test(lower)) {
    return "I can do exact arithmetic and some algebra and calculus, answer supported reading and English questions, solve some simple coding tasks, explain a few basic concepts, and search the web with sources when search is available. I can't hold an open-ended conversation or reason about anything outside those skills.";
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

  return null;
}
