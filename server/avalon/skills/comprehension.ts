/** Rule-based reading comprehension: structured passages, quantity word problems, simple facts. */
const comma = (n: number) => n.toLocaleString("en-US");
const INDUSTRY_Q = /^what was the main industry of (?:the town of )?[\w .'-]+? (?:historically|in the past|originally|before)\??$/i;

function passage(text: string) {
  const m = text.match(/(?:^|\n|> )\s*([A-Z][\w .'-]*?) was founded in (\d{3,4})\. For most of its history the main industry was ([\w -]+?), but today about (\d+(?:\.\d+)?)% of residents work in ([\w -]+?)\. The population is currently ([\d,]+)\./);
  if (!m) return null;
  const lines = text.trim().split("\n").map(l => l.trim()).filter(Boolean);
  return { town: m[1], founded: Number(m[2]), hist: m[3], pct: Number(m[4]), now: m[5], pop: Number(m[6].replace(/,/g, "")), question: lines[lines.length - 1].replace(/^>\s*/, "") };
}

function solvePassage(text: string): string | null {
  const p = passage(text);
  if (!p) return null;
  const q = p.question;
  if (/main industry/i.test(q) && /(historically|past|originally|most of its history|before)/i.test(q)) return p.hist;
  let m = q.match(/does a (?:majority|most) of (?:the )?residents work in ([\w -]+?)\?/i);
  if (m) {
    const asked = m[1].trim().toLowerCase();
    return asked === p.now.toLowerCase() && p.pct > 50 ? "Yes" : "No";
  }
  m = q.match(/how many years (?:passed|elapsed|have passed|later)[^?]*?(?:and|until|to) (?:the year )?(\d{3,4})/i);
  if (m) return String(Number(m[1]) - p.founded);
  if (/population/i.test(q)) {
    if (/doubl/i.test(q)) return comma(p.pop * 2);
    if (/trebl|tripl/i.test(q)) return comma(p.pop * 3);
    if (/half|halved/i.test(q)) return comma(p.pop / 2);
    if (/what is the (?:current )?population|how many (?:people|residents)/i.test(q)) return comma(p.pop);
  }
  if (/when was .* founded|what year was .* founded/i.test(q)) return String(p.founded);
  m = q.match(/what (?:percent|percentage|fraction) of residents work in ([\w -]+?)\?/i);
  if (m && m[1].trim().toLowerCase() === p.now.toLowerCase()) return `${p.pct}%`;
  m = q.match(/what do most residents (?:work in|do for work)|what industry (?:do|does) .* (?:work in|today)/i);
  if (m) return p.now;
  return null;
}

/* ---------- quantity stories ---------- */
function solveStory(text: string): string | null {
  const m = text.match(/^Read:\s*([\s\S]+?)\n\s*(How many [\s\S]+?\?|What colou?r [\s\S]+?\?|Who [\s\S]+?\?)\s*$/i);
  if (!m) return null;
  const story = m[1].trim(), question = m[2].trim();
  const holdings = new Map<string, number>();
  const key = (n: string) => n.toLowerCase();
  let color: string | null = null, thing: string | null = null;
  const add = (who: string, delta: number) => holdings.set(key(who), (holdings.get(key(who)) ?? 0) + delta);

  for (const sentence of story.split(/(?<=\.)\s+/).map(s => s.replace(/\.$/, "").trim()).filter(Boolean)) {
    const s = sentence.replace(/^(?:Then|After that|Later|Next),?\s*/i, "");
    let t: RegExpMatchArray | null;
    if ((t = s.match(/^(\w+) (?:has|had|started with|already had|owns|owned) (\d+)(?: (\w+))?(?: (\w+))?$/i))) {
      holdings.set(key(t[1]), Number(t[2]));
      if (t[4]) { color = t[3]; thing = t[4]; } else if (t[3]) thing = t[3];
    } else if ((t = s.match(/^(\w+) gave (\d+)(?: \w+)? to (\w+)$/i))) { add(t[1], -Number(t[2])); add(t[3], Number(t[2])); }
    else if ((t = s.match(/^(\w+) (?:found|bought|got|picked up|earned|received|collected|made|won)(?: (\d+))?(?: (\d+))? more$/i)) || (t = s.match(/^(\w+) (?:found|bought|got|picked up|earned|received|collected|made|won) (\d+)(?: \w+)?$/i))) add(t[1], Number(t[2] ?? t[3]));
    else if ((t = s.match(/^(\w+) (?:lost|ate|spent|used|dropped|sold|broke|threw away|gave away) (\d+)(?: \w+)?$/i))) add(t[1], -Number(t[2]));
    else return null;
  }

  let q: RegExpMatchArray | null;
  if ((q = question.match(/^What colou?r (?:are|is) the/i))) return color;
  if ((q = question.match(/^How many (?:\w+ )?(?:does|did) (\w+) have/i))) {
    const v = holdings.get(key(q[1]));
    return v === undefined ? null : String(v);
  }
  if ((q = question.match(/^How many (?:\w+ )?(?:do|did) (\w+) and (\w+) have(?: together| altogether| in all| in total)?/i))) {
    const a = holdings.get(key(q[1])), b = holdings.get(key(q[2]));
    return a === undefined || b === undefined ? null : String(a + b);
  }
  if ((q = question.match(/^Who has (?:the )?(more|most|fewer|fewest|less|least)/i))) {
    const entries = [...holdings];
    if (entries.length < 2) return null;
    const pickMax = /more|most/i.test(q[1]);
    const best = entries.reduce((a, b) => ((pickMax ? b[1] > a[1] : b[1] < a[1]) ? b : a));
    return best[0][0].toUpperCase() + best[0].slice(1);
  }
  void thing;
  return null;
}

export function solveComprehension(text: string): string | null {
  return solvePassage(text) ?? solveStory(text);
}
void INDUSTRY_Q;
