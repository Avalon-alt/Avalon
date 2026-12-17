"""
mathengine.py - Avalon's own math engine. No libraries, no AI provider.

  * recursive-descent parser (implicit multiplication, ^, !, %, functions)
  * EXACT arithmetic with fractions (1/3 stays 1/3, 0.1+0.2 is exactly 0.3)
  * equation solver: linear and quadratic exactly (incl. complex roots),
    anything else numerically
  * numeric derivative and definite integral, statistics, unit conversion
"""

from __future__ import annotations

import math
import statistics
from fractions import Fraction
import re


class MathError(Exception):
    """A problem with the math itself (bad syntax, divide by zero, ...)."""


CONSTS = {"pi": math.pi, "e": math.e, "tau": math.tau}

# ─────────────────────────────── tokenizer ────────────────────────────────

_TOKEN = re.compile(r"\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z_][A-Za-z_0-9]*)|(\*\*|//|[-+*/^(),=!%]))")


def tokenize(src: str) -> list[tuple[str, str]]:
    src, pos, out = src.strip(), 0, []
    while pos < len(src):
        m = _TOKEN.match(src, pos)
        if not m:
            raise MathError(f"I don't understand the character {src[pos]!r}")
        num, ident, op = m.groups()
        if num:
            out.append(("num", num))
        elif ident:
            out.append(("id", ident.lower()))
        else:
            out.append(("op", "^" if op == "**" else op))
        pos = m.end()
    return out


# ─────────────────────────────── functions ────────────────────────────────

def _sqrt(x):
    if x < 0:
        raise MathError("the square root of a negative number is not a real number")
    if isinstance(x, Fraction):
        rn, rd = math.isqrt(x.numerator), math.isqrt(x.denominator)
        if rn * rn == x.numerator and rd * rd == x.denominator:
            return Fraction(rn, rd)
    return math.sqrt(x)


def _cbrt(x):
    sign, v = (-1 if x < 0 else 1), abs(x)
    if isinstance(v, Fraction):
        rn, rd = round(v.numerator ** (1 / 3)), round(v.denominator ** (1 / 3))
        if rn ** 3 == v.numerator and rd ** 3 == v.denominator:
            return sign * Fraction(rn, rd)
    return sign * float(v) ** (1 / 3)


def _factorial(x):
    if not (isinstance(x, Fraction) and x.denominator == 1 and 0 <= x <= 1000):
        raise MathError("factorial needs a whole number from 0 to 1000")
    return Fraction(math.factorial(int(x)))


def _fl(fn):
    return lambda *a: fn(*[float(v) for v in a])


def _log(x, base=None):
    if float(x) <= 0:
        raise MathError("logarithm needs a positive number")
    return math.log10(float(x)) if base is None else math.log(float(x), float(base))


def _round(x, n=0):
    return Fraction(round(float(x), int(n))).limit_denominator(10 ** 9)


FUNCS = {
    "sqrt": _sqrt, "cbrt": _cbrt, "abs": abs, "factorial": _factorial,
    "sin": _fl(math.sin), "cos": _fl(math.cos), "tan": _fl(math.tan),
    "asin": _fl(math.asin), "acos": _fl(math.acos), "atan": _fl(math.atan),
    "sinh": _fl(math.sinh), "cosh": _fl(math.cosh), "tanh": _fl(math.tanh),
    "ln": lambda x: math.log(float(x)) if float(x) > 0 else (_ for _ in ()).throw(MathError("ln needs a positive number")),
    "log": _log, "log10": _log, "log2": lambda x: math.log2(float(x)),
    "exp": _fl(math.exp), "radians": _fl(math.radians), "degrees": _fl(math.degrees),
    "floor": lambda x: Fraction(math.floor(x)), "ceil": lambda x: Fraction(math.ceil(x)),
    "round": _round, "min": min, "max": max,
    "gcd": lambda a, b: Fraction(math.gcd(int(a), int(b))),
    "lcm": lambda a, b: Fraction(math.lcm(int(a), int(b))),
}

# ─────────────────────────────── parser ───────────────────────────────────


class _Parser:
    def __init__(self, tokens):
        self.t, self.i = tokens, 0

    def peek(self):
        return self.t[self.i] if self.i < len(self.t) else (None, None)

    def next(self):
        tok = self.peek()
        self.i += 1
        return tok

    def accept(self, kind, val=None):
        k, v = self.peek()
        if k == kind and (val is None or v == val):
            self.i += 1
            return True
        return False

    def parse(self):
        if not self.t:
            raise MathError("there is nothing to calculate")
        left = self.expr()
        right = self.expr() if self.accept("op", "=") else None
        if self.i < len(self.t):
            raise MathError(f"unexpected {self.peek()[1]!r}")
        return left, right

    def expr(self):
        node = self.term()
        while True:
            if self.accept("op", "+"):
                node = ("bin", "+", node, self.term())
            elif self.accept("op", "-"):
                node = ("bin", "-", node, self.term())
            else:
                return node

    def term(self):
        node = self.unary()
        while True:
            k, v = self.peek()
            if k == "op" and v in ("*", "/", "//"):
                self.i += 1
                node = ("bin", v, node, self.unary())
            elif k == "id" and v == "mod":
                self.i += 1
                node = ("bin", "mod", node, self.unary())
            elif k == "id" or (k == "op" and v == "("):  # implicit multiplication: 2x, 3(4+5), 2pi
                node = ("bin", "*", node, self.unary())
            else:
                return node

    def unary(self):
        if self.accept("op", "-"):
            return ("neg", self.unary())
        if self.accept("op", "+"):
            return self.unary()
        return self.power()

    def power(self):
        base = self.postfix()
        if self.accept("op", "^"):
            return ("bin", "^", base, self.unary())  # right-associative, allows 2^-3
        return base

    def postfix(self):
        node = self.primary()
        while True:
            if self.accept("op", "!"):
                node = ("call", "factorial", [node])
            elif self.accept("op", "%"):
                node = ("bin", "/", node, ("num", Fraction(100)))
            else:
                return node

    def primary(self):
        k, v = self.next()
        if k == "num":
            return ("num", Fraction(v))
        if k == "id":
            if v in FUNCS and self.peek() == ("op", "("):
                self.i += 1
                args = []
                if not self.accept("op", ")"):
                    while True:
                        args.append(self.expr())
                        if self.accept("op", ")"):
                            break
                        if not self.accept("op", ","):
                            raise MathError("expected ',' or ')'")
                return ("call", v, args)
            return ("var", v)
        if (k, v) == ("op", "("):
            node = self.expr()
            if not self.accept("op", ")"):
                raise MathError("a parenthesis was never closed")
            return node
        raise MathError("the expression ended unexpectedly" if k is None else f"unexpected {v!r}")


def parse(src: str):
    """Returns (left_ast, right_ast_or_None)."""
    return _Parser(tokenize(src)).parse()


# ─────────────────────────────── evaluator ────────────────────────────────

def _pow(a, b):
    if isinstance(a, Fraction) and isinstance(b, Fraction) and b.denominator == 1:
        n = int(b)
        if abs(n) > 5000:
            raise MathError("that exponent is too large")
        if a == 0 and n < 0:
            raise MathError("division by zero")
        return a ** n
    af, bf = float(a), float(b)
    if af < 0 and not bf.is_integer():
        raise MathError("that result is not a real number")
    if af == 0 and bf < 0:
        raise MathError("division by zero")
    return af ** bf


def _eval(node, env):
    k = node[0]
    if k == "num":
        return node[1]
    if k == "var":
        name = node[1]
        if name in env:
            return env[name]
        if name in CONSTS:
            return CONSTS[name]
        raise MathError(f"'{name}' doesn't have a value")
    if k == "neg":
        return -_eval(node[1], env)
    if k == "bin":
        op, a, b = node[1], _eval(node[2], env), _eval(node[3], env)
        if op == "+":
            return a + b
        if op == "-":
            return a - b
        if op == "*":
            return a * b
        if op == "^":
            return _pow(a, b)
        if b == 0:
            raise MathError("division by zero")
        if op == "/":
            return a / b
        if op == "//":
            return Fraction(math.floor(a / b)) if isinstance(a / b, Fraction) else math.floor(a / b)
        if op == "mod":
            return a % b
    if k == "call":
        return FUNCS[node[1]](*[_eval(a, env) for a in node[2]])
    raise MathError("I can't evaluate that")


def evaluate(node, env=None):
    try:
        return _eval(node, env or {})
    except ZeroDivisionError:
        raise MathError("division by zero")
    except (ValueError, OverflowError) as e:
        raise MathError(f"math error ({e})")
    except TypeError:
        raise MathError("that function was given the wrong number of values")


def free_vars(node, known=()) -> set[str]:
    k = node[0]
    if k == "var":
        return set() if node[1] in CONSTS or node[1] in known else {node[1]}
    if k == "neg":
        return free_vars(node[1], known)
    if k == "bin":
        return free_vars(node[2], known) | free_vars(node[3], known)
    if k == "call":
        return set().union(*[free_vars(a, known) for a in node[2]]) if node[2] else set()
    return set()


def calc(src: str, env=None):
    left, right = parse(src)
    if right is not None:
        raise MathError("that is an equation, so I need to solve it")
    return evaluate(left, env)


# ─────────────────────────────── formatting ───────────────────────────────

def fmt(v) -> str:
    if isinstance(v, Fraction):
        if v.denominator == 1:
            s = str(v.numerator)
            digits = s.lstrip("-")
            if len(digits) > 30:
                sign = "-" if s.startswith("-") else ""
                return f"{sign}{digits[0]}.{digits[1:7]}e+{len(digits) - 1} (a {len(digits)}-digit integer)"
            return s
        dec = f"{float(v):.10g}"
        if v.denominator <= 1000:
            return f"{v.numerator}/{v.denominator} (≈ {dec})"
        return dec
    if isinstance(v, float):
        if math.isnan(v) or math.isinf(v):
            return "undefined"
        if v.is_integer() and abs(v) < 1e15:
            return str(int(v))
        return f"{v:.10g}"
    return str(v)


# ─────────────────────────────── solver ───────────────────────────────────

def _bisect(f, lo, hi):
    flo = float(f(lo))
    for _ in range(100):
        mid = (lo + hi) / 2
        fm = float(f(mid))
        if fm == 0:
            return mid
        if flo * fm < 0:
            hi = mid
        else:
            lo, flo = mid, fm
    return (lo + hi) / 2


def _numeric_roots(f, lo=-1000.0, hi=1000.0, step=0.25):
    roots, prev = [], None
    for i in range(int((hi - lo) / step) + 1):
        x = lo + i * step
        try:
            y = float(f(x))
        except (MathError, ValueError, OverflowError):
            prev = None
            continue
        if y == 0:
            roots.append(x)
        elif prev is not None and prev[1] * y < 0:
            try:
                r = _bisect(f, prev[0], x)
                if abs(float(f(r))) < 1e-6:  # reject poles like 1/x
                    roots.append(r)
            except (MathError, ValueError, OverflowError):
                pass
        prev = (x, y)
    uniq = []
    for r in roots:
        if not any(abs(r - u) < 1e-6 for u in uniq):
            uniq.append(r)
    return uniq


def solve(src: str, env=None) -> tuple[str, list[str]]:
    """Solve an equation with one unknown. Returns (answer, reasoning steps)."""
    env = env or {}
    left, right = parse(src)
    if right is None:
        raise MathError("there is no '=' sign, so there is nothing to solve")
    names = sorted(free_vars(left, env) | free_vars(right, env))
    if not names:
        a, b = evaluate(left, env), evaluate(right, env)
        ok = abs(float(a) - float(b)) < 1e-9
        return f"{fmt(a)} = {fmt(b)} is {'true' if ok else 'false'}", ["No unknowns, so I just compared both sides."]
    if len(names) > 1:
        raise MathError(f"I can only solve for one unknown at a time, but I see: {', '.join(names)}")
    x = names[0]

    def f(v):
        return evaluate(left, {**env, x: v}) - evaluate(right, {**env, x: v})

    steps = [f"Moved everything to one side: left − right = 0, unknown is {x}."]
    try:
        f0, f1, fm1, f2, fm2, f3 = [f(Fraction(v)) for v in (0, 1, -1, 2, -2, 3)]
        poly = all(isinstance(t, Fraction) for t in (f0, f1, fm1, f2, fm2, f3))
    except MathError:
        poly = False

    if poly:
        c, a, b = f0, (f1 + fm1 - 2 * f0) / 2, (f1 - fm1) / 2
        poly = f2 == 4 * a + 2 * b + c and fm2 == 4 * a - 2 * b + c and f3 == 9 * a + 3 * b + c

    if poly:
        if a == 0 and b == 0:
            return ("every value works (it's an identity)" if c == 0 else "there is no solution"), steps
        if a == 0:
            r = -c / b
            steps.append(f"It simplifies to {fmt(b)}·{x} + {fmt(c)} = 0, so {x} = {fmt(-c)} / {fmt(b)}.")
            return f"{x} = {fmt(r)}", steps
        D = b * b - 4 * a * c
        steps.append(f"It's quadratic: a = {fmt(a)}, b = {fmt(b)}, c = {fmt(c)}.")
        steps.append(f"Discriminant D = b² − 4ac = {fmt(D)}.")
        if D == 0:
            return f"{x} = {fmt(-b / (2 * a))} (a double root)", steps
        if D > 0:
            sq = _sqrt(D)
            r1, r2 = sorted([(-b + sq) / (2 * a), (-b - sq) / (2 * a)], key=float)
            if isinstance(sq, Fraction):
                steps.append(f"D is a perfect square, so both roots are exact.")
                return f"{x} = {fmt(r1)} or {x} = {fmt(r2)}", steps
            steps.append(f"Roots are ({fmt(-b)} ± √{fmt(D)}) / {fmt(2 * a)}.")
            return f"{x} ≈ {fmt(r1)} or {x} ≈ {fmt(r2)}", steps
        re_part = -b / (2 * a)
        im_part = math.sqrt(float(-D)) / (2 * abs(float(a)))
        steps.append("D is negative, so there are no real roots, only complex ones.")
        lead = "" if re_part == 0 else f"{fmt(re_part)} "
        sign = "±" if re_part == 0 else "± "
        return f"{x} = {lead}{sign}{fmt(round(im_part, 10))}i  (no real solutions)", steps

    roots = _numeric_roots(f)
    steps.append("This isn't a simple linear/quadratic, so I searched for roots numerically between −1000 and 1000.")
    if not roots:
        return "I couldn't find a real solution between −1000 and 1000", steps
    shown = ", ".join(f"{x} ≈ {fmt(round(r, 8))}" for r in roots[:6])
    return shown, steps


# ─────────────────────────────── calculus & stats ─────────────────────────

def _clean(v: float) -> float:
    return float(round(v)) if abs(v - round(v)) < 1e-6 else round(v, 6)


def derivative_at(src: str, at: float, var: str = "x") -> float:
    left, _ = parse(src)
    f = lambda t: float(evaluate(left, {var: t}))
    h = 1e-5 * max(1.0, abs(at))
    return _clean((f(at + h) - f(at - h)) / (2 * h))


def integrate(src: str, a: float, b: float, var: str = "x", n: int = 2000) -> float:
    left, _ = parse(src)
    f = lambda t: float(evaluate(left, {var: t}))
    h = (b - a) / n
    total = f(a) + f(b) + sum((4 if i % 2 else 2) * f(a + i * h) for i in range(1, n))
    return _clean(total * h / 3)


def describe(fn: str, nums: list[float]) -> str:
    if not nums:
        raise MathError("I didn't find any numbers to work with")
    fn = fn.lower().replace(" ", "")
    if fn in ("mean", "average"):
        return fmt(Fraction(sum(Fraction(str(n)) for n in nums), len(nums)))
    if fn == "median":
        return fmt(statistics.median(nums))
    if fn == "mode":
        return ", ".join(fmt(m) for m in statistics.multimode(nums))
    if fn in ("sum", "total"):
        return fmt(sum(Fraction(str(n)) for n in nums))
    if fn in ("min", "minimum"):
        return fmt(min(nums))
    if fn in ("max", "maximum"):
        return fmt(max(nums))
    if fn == "range":
        return fmt(max(nums) - min(nums))
    if len(nums) < 2:
        raise MathError("I need at least two numbers for that")
    if fn in ("variance",):
        return f"{fmt(statistics.pvariance(nums))} (population); {fmt(statistics.variance(nums))} (sample)"
    if fn in ("standarddeviation", "std", "stddev"):
        return f"{fmt(statistics.pstdev(nums))} (population); {fmt(statistics.stdev(nums))} (sample)"
    raise MathError(f"I don't know how to compute '{fn}'")


# ─────────────────────────────── units ────────────────────────────────────

_UNITS: dict[str, tuple[str, float]] = {}


def _reg(cat: str, factor: float, names: str) -> None:
    for n in names.split():
        _UNITS[n] = (cat, factor)


_reg("length", 0.001, "mm millimeter millimeters millimetre millimetres")
_reg("length", 0.01, "cm centimeter centimeters centimetre centimetres")
_reg("length", 1, "m meter meters metre metres")
_reg("length", 1000, "km kilometer kilometers kilometre kilometres")
_reg("length", 0.0254, "in inch inches")
_reg("length", 0.3048, "ft foot feet")
_reg("length", 0.9144, "yd yard yards")
_reg("length", 1609.344, "mi mile miles")
_reg("mass", 1e-6, "mg milligram milligrams")
_reg("mass", 0.001, "g gram grams")
_reg("mass", 1, "kg kilogram kilograms")
_reg("mass", 0.028349523125, "oz ounce ounces")
_reg("mass", 0.45359237, "lb lbs pound pounds")
_reg("volume", 0.001, "ml milliliter milliliters millilitre millilitres")
_reg("volume", 1, "l liter liters litre litres")
_reg("volume", 3.785411784, "gal gallon gallons")
_reg("volume", 0.2365882365, "cup cups")
_reg("volume", 0.01478676478125, "tbsp tablespoon tablespoons")
_reg("volume", 0.00492892159375, "tsp teaspoon teaspoons")
_reg("time", 1, "s sec second seconds")
_reg("time", 60, "min minute minutes")
_reg("time", 3600, "h hr hour hours")
_reg("time", 86400, "day days")
_reg("time", 604800, "week weeks")
_reg("data", 1, "byte bytes")
_reg("data", 1e3, "kb kilobyte kilobytes")
_reg("data", 1e6, "mb megabyte megabytes")
_reg("data", 1e9, "gb gigabyte gigabytes")
_reg("data", 1e12, "tb terabyte terabytes")
_TEMPS = {"c": "c", "celsius": "c", "f": "f", "fahrenheit": "f", "k": "k", "kelvin": "k"}


def unit_known(u: str) -> bool:
    u = u.lower()
    return u in _UNITS or u in _TEMPS


def convert(value: float, a: str, b: str) -> str:
    a, b = a.lower(), b.lower()
    if a in _TEMPS and b in _TEMPS:
        src, dst = _TEMPS[a], _TEMPS[b]
        kelvin = {"c": value + 273.15, "f": (value - 32) * 5 / 9 + 273.15, "k": value}[src]
        out = {"c": kelvin - 273.15, "f": (kelvin - 273.15) * 9 / 5 + 32, "k": kelvin}[dst]
        return f"{fmt(value)} {a} = {fmt(round(out, 8))} {b}"
    if a not in _UNITS or b not in _UNITS:
        raise MathError("I don't know one of those units")
    (ca, fa), (cb, fb) = _UNITS[a], _UNITS[b]
    if ca != cb:
        raise MathError(f"I can't convert {ca} ({a}) to {cb} ({b}); they measure different things")
    return f"{fmt(value)} {a} = {fmt(round(value * fa / fb, 8))} {b}"
