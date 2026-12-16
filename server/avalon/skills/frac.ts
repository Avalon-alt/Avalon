/** Exact rational arithmetic on bigint, so answers never suffer float error. */
const abs = (x: bigint) => (x < 0n ? -x : x);
const gcd = (a: bigint, b: bigint): bigint => { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a || 1n; };

export class Frac {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint | number, d: bigint | number = 1n) {
    let nn = BigInt(n), dd = BigInt(d);
    if (dd === 0n) throw new Error("Division by zero");
    if (dd < 0n) { nn = -nn; dd = -dd; }
    const g = gcd(nn, dd);
    this.n = nn / g;
    this.d = dd / g;
  }
  static parse(text: string): Frac {
    const clean = text.replace(/[,\s]/g, "").replace(/[−–]/g, "-");
    const m = clean.match(/^([+-]?)(\d*)(?:\.(\d*))?$/);
    if (!m || (!m[2] && !m[3])) throw new Error(`Not a number: ${text}`);
    const frac = m[3] ?? "";
    const value = BigInt((m[2] || "0") + frac);
    const f = new Frac(value, 10n ** BigInt(frac.length));
    return m[1] === "-" ? f.neg() : f;
  }
  get isInt() { return this.d === 1n; }
  get sign() { return this.n < 0n ? -1 : this.n > 0n ? 1 : 0; }
  neg() { return new Frac(-this.n, this.d); }
  abs() { return new Frac(abs(this.n), this.d); }
  add(o: Frac) { return new Frac(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o: Frac) { return this.add(o.neg()); }
  mul(o: Frac) { return new Frac(this.n * o.n, this.d * o.d); }
  div(o: Frac) { return new Frac(this.n * o.d, this.d * o.n); }
  pow(k: number): Frac {
    if (k < 0) return new Frac(1).div(this.pow(-k));
    let r = new Frac(1);
    for (let i = 0; i < k; i++) r = r.mul(this);
    return r;
  }
  cmp(o: Frac) { const x = this.n * o.d - o.n * this.d; return x < 0n ? -1 : x > 0n ? 1 : 0; }
  eq(o: Frac) { return this.n === o.n && this.d === o.d; }
  toNumber() { return Number(this.n) / Number(this.d); }
  /** "7", "7/3" */
  toString() { return this.d === 1n ? `${this.n}` : `${this.n}/${this.d}`; }
  /** Fixed decimals, ties round away from zero (matches the training data's convention). */
  toFixed(places: number): string {
    const scale = 10n ** BigInt(places);
    const num = this.n * scale;
    let q = abs(num) / this.d;
    const rem = abs(num) % this.d;
    if (rem * 2n >= this.d) q += 1n;
    const s = q.toString().padStart(places + 1, "0");
    const body = places ? `${s.slice(0, -places)}.${s.slice(-places)}` : s;
    return (this.n < 0n ? "-" : "") + body;
  }
  /** Integer, or a trimmed decimal with at most `max` places. */
  toDecimalString(max = 10): string {
    if (this.isInt) return `${this.n}`;
    return this.toFixed(max).replace(/0+$/, "").replace(/\.$/, "");
  }
}

export const frac = (n: bigint | number, d: bigint | number = 1) => new Frac(n, d);
export function withCommas(intString: string): string {
  return intString.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
export { gcd };
