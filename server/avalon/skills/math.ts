import { calculate } from "./calc.js";
import { Frac, frac, gcd, withCommas } from "./frac.js";

const NUM = String.raw`-?\d[\d,]*(?:\.\d+)?`;
const clean = (s: string) => s.replace(/[−–]/g, "-");
const F = (s: string) => Frac.parse(s);
const list = (s: string) => clean(s).match(/-?\d+(?:\.\d+)?/g)?.map(x => Frac.parse(x)) ?? [];
const dpFrom = (text: string): number | null => {
  const m = text.match(/(\d)\s*(?:decimal\s*places?|d\.?p\.?)/i) ?? text.match(/round(?:ed)?\s+to\s+(\d)\s+decimal/i);
  return m ? Number(m[1]) : null;
};
const show = (f: Frac, dp: number | null = null) => (dp === null ? f.toDecimalString(6) : f.toFixed(dp));

/* ---------- polynomials in x ---------- */
type Poly = Map<number, Frac>;
export function parsePoly(input: string): Poly | null {
  const s = clean(input).replace(/\s+/g, "").replace(/\*/g, "").replace(/\*\*/g, "^").replace(/-/g, "+-").replace(/^f\(x\)=/i, "");
  const poly: Poly = new Map();
  for (const term of s.split("+").filter(Boolean)) {
    const m = term.match(/^(-?)(\d+(?:\.\d+)?)?(x(?:\^(\d+))?)?$/);
    if (!m || (!m[2] && !m[3])) return null;
    let coef = m[2] ? Frac.parse(m[2]) : frac(1);
    if (m[1]) coef = coef.neg();
    const exp = m[3] ? (m[4] ? Number(m[4]) : 1) : 0;
    poly.set(exp, (poly.get(exp) ?? frac(0)).add(coef));
  }
  return poly.size ? poly : null;
}
function formatPoly(poly: Poly): string {
  const terms = [...poly.entries()].filter(([, c]) => c.sign !== 0).sort(([a], [b]) => b - a);
  if (!terms.length) return "0";
  let out = "";
  terms.forEach(([exp, c], i) => {
    const mag = c.abs();
    const coef = exp !== 0 && mag.eq(frac(1)) ? "" : mag.isInt ? mag.toString() : `(${mag})`;
    const body = exp === 0 ? mag.toString() : `${coef}x${exp === 1 ? "" : `^${exp}`}`;
    out += i === 0 ? (c.sign < 0 ? "-" : "") + body : ` ${c.sign < 0 ? "-" : "+"} ${body}`;
  });
  return out;
}
const evalPoly = (p: Poly, x: Frac) => [...p].reduce((sum, [e, c]) => sum.add(c.mul(x.pow(e))), frac(0));
const integrate = (p: Poly): Poly => new Map([...p].map(([e, c]) => [e + 1, c.div(frac(e + 1))]));

/* ---------- number theory helpers ---------- */
function primeFactors(n: number): number[] {
  const out: number[] = [];
  for (let p = 2; p * p <= n; p++) while (n % p === 0) { out.push(p); n /= p; }
  if (n > 1) out.push(n);
  return out;
}
const isPrime = (n: number) => n > 1 && primeFactors(n).length === 1 && primeFactors(n)[0] === n;
const factorial = (n: number): bigint => { let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; return r; };

/* ---------- unit conversion ---------- */
type Unit = { dim: string; f: number; names: string[] };
const UNITS: Unit[] = [
  { dim: "length", f: 1, names: ["m", "meter", "meters", "metre", "metres"] },
  { dim: "length", f: 1000, names: ["km", "kilometer", "kilometers", "kilometre", "kilometres"] },
  { dim: "length", f: 0.01, names: ["cm", "centimeter", "centimeters", "centimetre", "centimetres"] },
  { dim: "length", f: 0.001, names: ["mm", "millimeter", "millimeters"] },
  { dim: "length", f: 1609.344, names: ["mi", "mile", "miles"] },
  { dim: "length", f: 0.9144, names: ["yd", "yard", "yards"] },
  { dim: "length", f: 0.3048, names: ["ft", "foot", "feet"] },
  { dim: "length", f: 0.0254, names: ["in", "inch", "inches"] },
  { dim: "mass", f: 1, names: ["kg", "kilogram", "kilograms", "kilo", "kilos"] },
  { dim: "mass", f: 0.001, names: ["g", "gram", "grams"] },
  { dim: "mass", f: 0.45359237, names: ["lb", "lbs", "pound", "pounds"] },
  { dim: "mass", f: 0.028349523125, names: ["oz", "ounce", "ounces"] },
  { dim: "mass", f: 1000, names: ["tonne", "tonnes", "metric ton", "metric tons"] },
  { dim: "volume", f: 1, names: ["l", "liter", "liters", "litre", "litres"] },
  { dim: "volume", f: 0.001, names: ["ml", "milliliter", "milliliters"] },
  { dim: "volume", f: 3.785411784, names: ["gal", "gallon", "gallons"] },
  { dim: "volume", f: 0.946352946, names: ["qt", "quart", "quarts"] },
  { dim: "volume", f: 0.2365882365, names: ["cup", "cups"] },
  { dim: "time", f: 1, names: ["s", "sec", "second", "seconds"] },
  { dim: "time", f: 60, names: ["min", "minute", "minutes"] },
  { dim: "time", f: 3600, names: ["h", "hr", "hour", "hours"] },
  { dim: "time", f: 86400, names: ["day", "days"] },
  { dim: "time", f: 604800, names: ["week", "weeks"] },
  { dim: "data", f: 1, names: ["byte", "bytes"] },
  { dim: "data", f: 1024, names: ["kb", "kilobyte", "kilobytes"] },
  { dim: "data", f: 1024 ** 2, names: ["mb", "megabyte", "megabytes"] },
  { dim: "data", f: 1024 ** 3, names: ["gb", "gigabyte", "gigabytes"] },
  { dim: "speed", f: 1, names: ["m/s"] },
  { dim: "speed", f: 0.277777778, names: ["km/h", "kph", "kmh"] },
  { dim: "speed", f: 0.44704, names: ["mph"] },
];
const findUnit = (name: string) => UNITS.find(u => u.names.includes(name.toLowerCase().trim()));
const TEMPS: Record<string, string> = { c: "c", celsius: "c", "°c": "c", f: "f", fahrenheit: "f", "°f": "f", k: "k", kelvin: "k" };
function sig(x: number): string {
  if (Number.isInteger(x)) return String(x);
  return String(Number(x.toPrecision(6)));
}
function convertUnits(text: string): string | null {
  const m = clean(text).match(/(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*(°?[a-z/]+(?:\s+tons?)?)\s+(?:to|in|into|as)\s+(°?[a-z/]+)\b/i)
    ?? clean(text).match(/how many\s+([a-z/]+)\s+(?:are\s+)?in\s+(-?\d+(?:\.\d+)?)\s*([a-z/]+)/i)?.slice().reverse().slice(0, 4).reverse();
  if (!m) return null;
  let value: number, from: string, to: string;
  if (/^how many/i.test(text)) { to = m[1]; value = Number(m[2]); from = m[3]; } else { value = Number(m[1]); from = m[2]; to = m[3]; }
  const ft = TEMPS[from.toLowerCase()], tt = TEMPS[to.toLowerCase()];
  if (ft && tt && /temperature|degrees|°|celsius|fahrenheit|kelvin/i.test(text)) {
    const c = ft === "c" ? value : ft === "f" ? (value - 32) * 5 / 9 : value - 273.15;
    const out = tt === "c" ? c : tt === "f" ? c * 9 / 5 + 32 : c + 273.15;
    return `${value}° ${from.replace("°", "").toUpperCase()} = ${sig(Number(out.toFixed(2)))}° ${to.replace("°", "").toUpperCase()}`;
  }
  const a = findUnit(from), b = findUnit(to);
  if (!a || !b || a.dim !== b.dim) return null;
  return `${value} ${from} = ${sig(value * a.f / b.f)} ${to}`;
}

/* ---------- the solver ---------- */
export function solveMath(raw: string): string | null {
  const text = clean(raw).trim();

  // Statistics: median / mean / average / mode / range of a list
  let m = text.match(/\b(median|mean|average|mode|range)\b[^:\d-]*?(?:\([^)]*\))?[^:\d-]*?(?:of|for)?:?\s*([-\d.,\s]+(?:and\s+[-\d.,\s]+)?)[.?]?\s*$/i);
  if (m) {
    const nums = list(m[2]);
    if (nums.length >= 2) {
      const sorted = [...nums].sort((a, b) => a.cmp(b));
      const kind = m[1].toLowerCase();
      if (kind === "median") {
        const n = sorted.length;
        return (n % 2 ? sorted[(n - 1) / 2] : sorted[n / 2 - 1].add(sorted[n / 2]).div(frac(2))).toDecimalString();
      }
      if (kind === "mean" || kind === "average") {
        const mean = nums.reduce((s, x) => s.add(x), frac(0)).div(frac(nums.length));
        return show(mean, dpFrom(text));
      }
      if (kind === "range") return sorted[sorted.length - 1].sub(sorted[0]).toDecimalString();
      const counts = new Map<string, number>();
      for (const x of nums) counts.set(x.toString(), (counts.get(x.toString()) ?? 0) + 1);
      const top = Math.max(...counts.values());
      const modes = [...counts].filter(([, c]) => c === top).map(([k]) => k);
      return top === 1 ? "No mode (every value appears once)" : modes.join(", ");
    }
  }

  // Percentage change
  m = text.match(/from\s+\$?(-?[\d,.]+)\s+to\s+\$?(-?[\d,.]+)[\s\S]*percent(?:age)?\s+(?:change|increase|decrease|difference)|percent(?:age)?\s+(?:change|increase|decrease)\s+from\s+\$?([\d,.]+)\s+to\s+\$?([\d,.]+)/i);
  if (m) {
    const a = F(m[1] ?? m[3]), b = F(m[2] ?? m[4]);
    if (a.sign !== 0) return `${b.sub(a).mul(frac(100)).div(a).toFixed(dpFrom(text) ?? 1)}%`;
  }

  // Compound interest
  m = text.match(/(?:invest|deposit|put)\w*\s+\$?(\d[\d,]*(?:\.\d+)?)\s+at\s+(\d+(?:\.\d+)?)\s*%[^?]*?compounded\s+(annually|yearly|monthly|quarterly|semi-?annually|daily)[^?]*?(?:after|for|over)\s+(\d+)\s+years?/i);
  if (m) {
    const perYear = { annually: 1, yearly: 1, monthly: 12, quarterly: 4, semiannually: 2, "semi-annually": 2, daily: 365 }[m[3].toLowerCase()] ?? 1;
    const rate = F(m[2]).div(frac(100)).div(frac(perYear));
    const v = F(m[1]).mul(frac(1).add(rate).pow(perYear * Number(m[4])));
    const cents = v.toFixed(2);
    const [w, c] = cents.split(".");
    return `$${withCommas(w)}.${c}`;
  }

  // Determinants
  m = text.match(/determinant of (?:the )?(?:matrix )?\[\s*\[([^\]]+)\]\s*,\s*\[([^\]]+)\](?:\s*,\s*\[([^\]]+)\])?\s*\]/i);
  if (m) {
    const rows = [m[1], m[2], m[3]].filter(Boolean).map(r => list(r));
    if (rows.length === 2 && rows.every(r => r.length === 2)) return rows[0][0].mul(rows[1][1]).sub(rows[0][1].mul(rows[1][0])).toDecimalString();
    if (rows.length === 3 && rows.every(r => r.length === 3)) {
      const [[a, b, c], [d, e, f], [g, h, i]] = rows;
      return a.mul(e.mul(i).sub(f.mul(h))).sub(b.mul(d.mul(i).sub(f.mul(g)))).add(c.mul(d.mul(h).sub(e.mul(g)))).toDecimalString();
    }
  }

  // Linear equation in x
  m = text.match(/^(?:solve(?: for x)?|find x)\s*[:,]?\s*([^=]+)=([^=]+)$/i);
  if (m && /x/i.test(text) && !/x\^2|x²/.test(text)) {
    const l = parsePoly(m[1].trim()), r = parsePoly(m[2].trim().replace(/[.?]$/, ""));
    if (l && r) {
      const get = (p: Poly, e: number) => p.get(e) ?? frac(0);
      const a = get(l, 1).sub(get(r, 1)), b = get(r, 0).sub(get(l, 0));
      if (a.sign === 0) return b.sign === 0 ? "Infinitely many solutions" : "No solution";
      return `x = ${b.div(a).toDecimalString()}`;
    }
  }

  // Quadratic roots
  m = text.match(/(?:roots? of|solve(?: for x)?|find x(?: in)?)\s*[:,]?\s*([^=]+)=\s*([^=?]+?)\s*[.?]?$/i);
  if (m && /x\^2|x²/.test(m[1])) {
    const l = parsePoly(m[1].replace(/x²/g, "x^2")), r = parsePoly(m[2].replace(/x²/g, "x^2"));
    if (l && r) {
      const g = (p: Poly, e: number) => p.get(e) ?? frac(0);
      const a = g(l, 2).sub(g(r, 2)), b = g(l, 1).sub(g(r, 1)), c = g(l, 0).sub(g(r, 0));
      if (a.sign !== 0 && [...l.keys(), ...r.keys()].every(k => k <= 2)) {
        const disc = b.mul(b).sub(frac(4).mul(a).mul(c));
        if (disc.sign < 0) return "No real roots (the discriminant is negative).";
        const isSquare = (x: bigint) => { if (x < 0n) return null; let s = BigInt(Math.floor(Math.sqrt(Number(x)))); while (s * s > x) s--; while ((s + 1n) * (s + 1n) <= x) s++; return s * s === x ? s : null; };
        const sn = isSquare(disc.n), sd = isSquare(disc.d);
        if (sn !== null && sd !== null) {
          const root = new Frac(sn, sd);
          const two = frac(2).mul(a);
          const rs = [b.neg().sub(root).div(two), b.neg().add(root).div(two)].sort((p, q) => p.cmp(q));
          return rs[0].eq(rs[1]) ? `x = ${rs[0]}` : `x = ${rs[0]} or x = ${rs[1]}`;
        }
        const d = disc.toNumber(), A = a.toNumber(), B = b.toNumber();
        const r1 = (-B - Math.sqrt(d)) / (2 * A), r2 = (-B + Math.sqrt(d)) / (2 * A);
        return `x = (${b.neg()} ± √${disc.toDecimalString()}) / ${frac(2).mul(a).toDecimalString()} ≈ ${sig(Math.min(r1, r2))} or ${sig(Math.max(r1, r2))}`;
      }
    }
  }

  // Probability of drawing a colour from a bag
  m = text.match(/holds?\s+(\d+)\s+(\w+)\s+and\s+(\d+)\s+(\w+)\s+\w+[^?]*probability of (?:drawing|picking|choosing)\s+an?\s+(\w+)/i);
  if (m) {
    const a = Number(m[1]), b = Number(m[3]);
    const hit = m[5].toLowerCase() === m[2].toLowerCase() ? a : m[5].toLowerCase() === m[4].toLowerCase() ? b : null;
    if (hit !== null && a + b > 0) return frac(hit, a + b).toString();
  }

  // Calculus
  m = text.match(/(?:definite\s+)?integral of\s+(.+?)\s+from\s+(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)/i) ?? text.match(/^integrate\s+(.+?)\s+from\s+(-?[\d.]+)\s+to\s+(-?[\d.]+)/i);
  if (m) {
    const p = parsePoly(m[1].replace(/\bdx\b/i, ""));
    if (p) { const P = integrate(p); return evalPoly(P, F(m[3])).sub(evalPoly(P, F(m[2]))).toString(); }
  }
  m = text.match(/(?:differentiate|derivative of|d\/dx(?: of)?)\s*(?:f\(x\)\s*=\s*)?(.+?)[.?]?$/i);
  if (m) {
    const p = parsePoly(m[1]);
    if (p) {
      const d: Poly = new Map();
      for (const [e, c] of p) if (e > 0) d.set(e - 1, c.mul(frac(e)));
      return `f'(x) = ${formatPoly(d)}`;
    }
  }

  // Fractions
  m = text.match(/(-?\d+)\s*\/\s*(\d+)\s*([+\-×x*÷\/])\s*(-?\d+)\s*\/\s*(\d+)/);
  if (m && /(?:what is|simplify|calculate|compute|evaluate)/i.test(text)) {
    const a = frac(Number(m[1]), Number(m[2])), b = frac(Number(m[4]), Number(m[5]));
    const op = m[3];
    if (!(Number(m[2]) === 0 || Number(m[5]) === 0)) {
      if ((op === "÷" || op === "/") && b.sign === 0) return null;
      return (op === "+" ? a.add(b) : op === "-" ? a.sub(b) : op === "÷" || op === "/" ? a.div(b) : a.mul(b)).toString();
    }
  }
  m = text.match(/simplify\s+(-?\d+)\s*\/\s*(\d+)/i);
  if (m && Number(m[2]) !== 0) return frac(Number(m[1]), Number(m[2])).toString();

  // Counting dots
  m = text.match(/count the dots:\s*((?:●\s*)+)/i);
  if (m) return String([...m[1]].filter(c => c === "●").length);

  // Sequences
  m = text.match(/what (?:number )?comes next\??\s*([-\d,\s]+),\s*\?/i) ?? text.match(/(?:next (?:number|term)[^:]*:|what is the next (?:number|term)[^:]*:)\s*([-\d,\s]+)/i);
  if (m) {
    const s = list(m[1]);
    if (s.length >= 3) {
      const d1 = s.slice(1).map((x, i) => x.sub(s[i]));
      if (d1.every(x => x.eq(d1[0]))) return s[s.length - 1].add(d1[0]).toString();
      if (s.every(x => x.sign !== 0)) {
        const rs = s.slice(1).map((x, i) => x.div(s[i]));
        if (rs.every(x => x.eq(rs[0]))) return s[s.length - 1].mul(rs[0]).toString();
      }
      if (s.length >= 4) {
        const d2 = d1.slice(1).map((x, i) => x.sub(d1[i]));
        if (d2.every(x => x.eq(d2[0]))) return s[s.length - 1].add(d1[d1.length - 1].add(d2[0])).toString();
      }
      if (s.length >= 4 && s.slice(2).every((x, i) => x.eq(s[i].add(s[i + 1])))) return s[s.length - 1].add(s[s.length - 2]).toString();
    }
  }

  // Percent of
  m = text.match(/(-?\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(-?\d[\d,]*(?:\.\d+)?)/i);
  if (m && /^(?:what(?:'s| is)?|calculate|compute|find)?\s*\d/i.test(text)) return `${m[1]}% of ${m[2]} = ${F(m[1]).mul(F(m[2])).div(frac(100)).toDecimalString()}.`;

  // Number theory
  m = text.match(/\bis\s+(\d+)\s+(?:a\s+)?prime\b/i);
  if (m) return isPrime(Number(m[1])) ? `Yes, ${m[1]} is prime.` : `No, ${m[1]} is not prime${Number(m[1]) > 1 ? ` (${primeFactors(Number(m[1])).join(" × ")})` : ""}.`;
  m = text.match(/prime factor(?:s|ization)? of\s+(\d+)/i);
  if (m && Number(m[1]) > 1 && Number(m[1]) < 1e12) { const f = primeFactors(Number(m[1])); const c = new Map<number, number>(); f.forEach(p => c.set(p, (c.get(p) ?? 0) + 1)); return [...c].map(([p, k]) => (k > 1 ? `${p}^${k}` : `${p}`)).join(" × "); }
  m = text.match(/\b(gcd|gcf|hcf|greatest common (?:divisor|factor)|lcm|least common multiple)\b[^\d-]*(-?\d+)[^\d-]+(-?\d+)/i);
  if (m) {
    const a = BigInt(m[2]), b = BigInt(m[3]);
    const g = gcd(a, b);
    return /lcm|least/i.test(m[1]) ? String(g === 0n ? 0n : (a < 0n ? -a : a) / g * (b < 0n ? -b : b)) : String(g);
  }
  m = text.match(/(?:what is\s+)?\b(\d{1,3})\s*(?:!|factorial)|factorial of\s+(\d{1,3})/i);
  if (m) return String(factorial(Number(m[1] ?? m[2])));

  // Base conversion
  m = text.match(/convert\s+(\d+)\s+(?:from decimal\s+)?to\s+(binary|hex(?:adecimal)?|octal)/i);
  if (m) { const base = /bin/i.test(m[2]) ? 2 : /oct/i.test(m[2]) ? 8 : 16; return Number(m[1]).toString(base).toUpperCase(); }

  return convertUnits(text) ?? calculate(text);
}
