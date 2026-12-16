import { Frac, frac } from "./frac.js";

/** Natural-language-tolerant expression evaluator: exact rationals where possible, floats otherwise. */
type Node =
  | { t: "num"; v: Frac }
  | { t: "bin"; op: string; l: Node; r: Node }
  | { t: "neg"; x: Node }
  | { t: "fact"; x: Node }
  | { t: "fn"; name: string; x: Node }
  | { t: "const"; name: string };

class NotExact extends Error {}
const FUNCS = new Set(["sqrt", "cbrt", "abs", "sin", "cos", "tan", "asin", "acos", "atan", "ln", "log", "log2", "exp", "floor", "ceil", "round"]);

export function normalizeExpression(input: string): string {
  return input.toLowerCase()
    .replace(/[?]+\s*$/, "").replace(/\s*=\s*$/, "")
    .replace(/^\s*(?:what(?:'s|\s+is)?|whats|calculate|compute|evaluate|find|how much is|solve|simplify)\s*/, "")
    .replace(/[$,]/g, "").replace(/[−–]/g, "-").replace(/×/g, "*").replace(/÷/g, "/").replace(/\*\*/g, "^")
    .replace(/the square root of\s*(\([^)]*\)|[\d.]+)|square root of\s*(\([^)]*\)|[\d.]+)/g, (_, a, b) => `sqrt(${a ?? b})`)
    .replace(/the cube root of\s*(\([^)]*\)|[\d.]+)|cube root of\s*(\([^)]*\)|[\d.]+)/g, (_, a, b) => `cbrt(${a ?? b})`)
    .replace(/(\d+(?:\.\d+)?|\))\s*squared\b/g, "$1^2").replace(/(\d+(?:\.\d+)?|\))\s*cubed\b/g, "$1^3")
    .replace(/\bto the power of\b|\braised to(?: the power of)?\b/g, "^")
    .replace(/\bmultiplied by\b|\btimes\b/g, "*").replace(/\bdivided by\b|\bover\b/g, "/")
    .replace(/\bplus\b|\band\b(?=\s*\d)/g, "+").replace(/\bminus\b|\bless\b/g, "-")
    .replace(/\bmodulo\b|\bmod\b/g, "%")
    .replace(/(\d)\s*x\s*(?=\d)/g, "$1*")
    .replace(/\s+/g, " ").replace(/[.]+$/, "").trim();
}

function parse(src: string): Node {
  let i = 0;
  const ws = () => { while (src[i] === " ") i++; };
  const peek = () => (ws(), src[i]);
  function primary(): Node {
    ws();
    if (src[i] === "(") { i++; const e = expr(); if (peek() !== ")") throw new Error("paren"); i++; return e; }
    const num = src.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)/);
    if (num) { i += num[0].length; return { t: "num", v: Frac.parse(num[0]) }; }
    const id = src.slice(i).match(/^[a-z][a-z0-9]*/);
    if (id) {
      i += id[0].length;
      if (id[0] === "pi" || id[0] === "e") return { t: "const", name: id[0] };
      if (!FUNCS.has(id[0])) throw new Error(`unknown ${id[0]}`);
      if (peek() !== "(") throw new Error("fn paren");
      i++; const x = expr(); if (peek() !== ")") throw new Error("paren"); i++;
      return { t: "fn", name: id[0], x };
    }
    throw new Error("unexpected");
  }
  function postfix(): Node { let n = primary(); while (peek() === "!") { i++; n = { t: "fact", x: n }; } return n; }
  function power(): Node { const base = postfix(); if (peek() === "^") { i++; return { t: "bin", op: "^", l: base, r: unary() }; } return base; }
  function unary(): Node { if (peek() === "-") { i++; return { t: "neg", x: unary() }; } if (peek() === "+") { i++; return unary(); } return power(); }
  function term(): Node {
    let n = unary();
    while (["*", "/", "%"].includes(peek())) { const op = src[i++]; n = { t: "bin", op, l: n, r: unary() }; }
    return n;
  }
  function expr(): Node {
    let n = term();
    while (peek() === "+" || peek() === "-") { const op = src[i++]; n = { t: "bin", op, l: n, r: term() }; }
    return n;
  }
  const tree = expr();
  if (peek() !== undefined) throw new Error("trailing");
  return tree;
}

function exact(n: Node): Frac {
  switch (n.t) {
    case "num": return n.v;
    case "neg": return exact(n.x).neg();
    case "const": case "fn": throw new NotExact();
    case "fact": { const v = exact(n.x); if (!v.isInt || v.sign < 0 || v.n > 170n) throw new NotExact(); let r = 1n; for (let k = 2n; k <= v.n; k++) r *= k; return new Frac(r); }
    case "bin": {
      const l = exact(n.l), r = exact(n.r);
      switch (n.op) {
        case "+": return l.add(r);
        case "-": return l.sub(r);
        case "*": return l.mul(r);
        case "/": if (r.sign === 0) throw new Error("Division by zero"); return l.div(r);
        case "%": if (r.sign === 0) throw new Error("Division by zero"); if (!l.isInt || !r.isInt) throw new NotExact(); return new Frac(((l.n % r.n) + r.n) % r.n);
        default: if (!r.isInt || r.n > 400n || r.n < -400n) throw new NotExact(); return l.pow(Number(r.n));
      }
    }
  }
}

function float(n: Node, deg: boolean): number {
  switch (n.t) {
    case "num": return n.v.toNumber();
    case "neg": return -float(n.x, deg);
    case "const": return n.name === "pi" ? Math.PI : Math.E;
    case "fact": { const v = float(n.x, deg); if (!Number.isInteger(v) || v < 0 || v > 170) throw new Error("factorial"); let r = 1; for (let k = 2; k <= v; k++) r *= k; return r; }
    case "fn": {
      const x = float(n.x, deg), toRad = deg ? Math.PI / 180 : 1;
      const f: Record<string, number> = { sqrt: Math.sqrt(x), cbrt: Math.cbrt(x), abs: Math.abs(x), sin: Math.sin(x * toRad), cos: Math.cos(x * toRad), tan: Math.tan(x * toRad), asin: Math.asin(x) / toRad, acos: Math.acos(x) / toRad, atan: Math.atan(x) / toRad, ln: Math.log(x), log: Math.log10(x), log2: Math.log2(x), exp: Math.exp(x), floor: Math.floor(x), ceil: Math.ceil(x), round: Math.round(x) };
      return f[n.name];
    }
    case "bin": {
      const l = float(n.l, deg), r = float(n.r, deg);
      switch (n.op) {
        case "+": return l + r; case "-": return l - r; case "*": return l * r;
        case "/": if (r === 0) throw new Error("Division by zero"); return l / r;
        case "%": if (r === 0) throw new Error("Division by zero"); return ((l % r) + r) % r;
        default: return l ** r;
      }
    }
  }
}

const hasOnlyTwoFiveFactors = (d: bigint) => { while (d % 2n === 0n) d /= 2n; while (d % 5n === 0n) d /= 5n; return d === 1n; };

/** Returns "expr = value." or null if this is not a calculation. */
export function calculate(text: string): string | null {
  const source = normalizeExpression(text);
  if (!/[\d]/.test(source) && !/\b(pi|e)\b/.test(source)) return null;
  if (!/[+\-*/^%!]|\b[a-z]+\(/.test(source)) return null;
  if (/^[\d\s.]+$/.test(source)) return null;
  let tree: Node;
  try { tree = parse(source); } catch { return null; }
  const pretty = source.replace(/\*/g, " × ").replace(/\//g, " ÷ ").replace(/\s+/g, " ").replace(/\s*([+\-^%])\s*/g, " $1 ").replace(/\^ /g, "^").replace(/ \^/g, "^").replace(/\( /g, "(").replace(/ \)/g, ")").replace(/^ - /, "-").trim();
  try {
    const v = exact(tree);
    if (v.isInt) return `${pretty} = ${v}.`;
    return `${pretty} ${hasOnlyTwoFiveFactors(v.d) ? "=" : "≈"} ${v.toDecimalString(10)}.`;
  } catch (e) {
    if (e instanceof Error && e.message === "Division by zero") return "Division by zero is undefined.";
    if (!(e instanceof NotExact)) return null;
  }
  try {
    const x = float(tree, /degree|°/i.test(text));
    if (!Number.isFinite(x)) return "That has no real-number result.";
    const nearInt = Math.abs(x - Math.round(x)) < 1e-9 * Math.max(1, Math.abs(x));
    return nearInt ? `${pretty} = ${Math.round(x)}.` : `${pretty} ≈ ${Number(x.toPrecision(12))}.`;
  } catch (e) {
    return e instanceof Error && e.message === "Division by zero" ? "Division by zero is undefined." : null;
  }
}
