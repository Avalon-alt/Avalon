"""Reference solvers for Avalon's templated task families (used to build and
validate the held-out benchmark). Pure standard library, no network."""
from __future__ import annotations
import math
import re
from fractions import Fraction
from decimal import Decimal, ROUND_HALF_UP


def fmt_fraction(value: Fraction) -> str:
    return str(value.numerator) if value.denominator == 1 else f"{value.numerator}/{value.denominator}"


def round_half_up(value: Fraction | float, places: int) -> str:
    quant = Decimal(1).scaleb(-places)
    d = Decimal(Fraction(value).numerator) / Decimal(Fraction(value).denominator)
    return str(d.quantize(quant, rounding=ROUND_HALF_UP))


def solve(q: str) -> str | None:
    """Return the gold answer for a question, or None if the family is unknown."""
    m = re.fullmatch(r"What is (-?\d+) ([+\-×x*]) (-?\d+)\?", q)
    if m:
        a, op, b = int(m[1]), m[2], int(m[3])
        return str(a + b if op == "+" else a - b if op == "-" else a * b)
    m = re.fullmatch(r"Find the median of: ([\d, \-]+)\.", q)
    if m:
        nums = sorted(int(x) for x in m[1].split(","))
        n = len(nums)
        mid = Fraction(nums[n // 2]) if n % 2 else Fraction(nums[n // 2 - 1] + nums[n // 2], 2)
        return fmt_fraction(mid) if mid.denominator == 1 else str(float(mid))
    m = re.fullmatch(r"Find the mean \((\d) decimal places?\) of: ([\d, \-]+)\.", q)
    if m:
        nums = [int(x) for x in m[2].split(",")]
        return round_half_up(Fraction(sum(nums), len(nums)), int(m[1]))
    m = re.fullmatch(r"A price changes from \$(\d+) to \$(\d+)\. What is the percentage change \((\d) decimal places?\)\?", q)
    if m:
        a, b = int(m[1]), int(m[2])
        pct = Fraction((b - a) * 100, a)
        return round_half_up(pct, int(m[3])) + "%"
    m = re.fullmatch(r"You invest \$([\d,]+) at (\d+(?:\.\d+)?)% interest compounded annually\. What is it worth after (\d+) years\? \(nearest cent\)", q)
    if m:
        p = Fraction(m[1].replace(",", ""))
        r = Fraction(m[2]) / 100
        v = p * (1 + r) ** int(m[3])
        s = round_half_up(v, 2)
        whole, frac = s.split(".")
        return f"${int(whole):,}.{frac}"
    m = re.fullmatch(r"Find the determinant of the matrix \[\[(-?\d+), (-?\d+)\], \[(-?\d+), (-?\d+)\]\]\.", q)
    if m:
        a, b, c, d = map(int, m.groups())
        return str(a * d - b * c)
    m = re.fullmatch(r"Solve for x: (-?\d*)x ([+-]) (\d+) = (-?\d+)", q)
    if m:
        coef = {"": 1, "-": -1}.get(m[1], None)
        coef = int(m[1]) if coef is None else coef
        const = int(m[3]) * (1 if m[2] == "+" else -1)
        x = Fraction(int(m[4]) - const, coef)
        return f"x = {fmt_fraction(x)}"
    m = re.fullmatch(r"A bag holds (\d+) red and (\d+) blue marbles\. What is the probability of drawing a red marble\? Give a simplified fraction\.", q)
    if m:
        return fmt_fraction(Fraction(int(m[1]), int(m[1]) + int(m[2])))
    m = re.fullmatch(r"Evaluate the definite integral of (\d+)x\^(\d+) from (\d+) to (\d+)\.", q)
    if m:
        c, n, lo, hi = map(int, m.groups())
        return fmt_fraction(Fraction(c, n + 1) * (Fraction(hi) ** (n + 1) - Fraction(lo) ** (n + 1)))
    m = re.fullmatch(r"Differentiate f\(x\) = (\d+)x\^(\d+)\.", q)
    if m:
        c, n = int(m[1]), int(m[2])
        k = c * n
        if n == 1:
            return f"f'(x) = {k}"
        return f"f'(x) = {k}x" if n == 2 else f"f'(x) = {k}x^{n - 1}"
    m = re.fullmatch(r"What is (\d+)/(\d+) ([+\-]) (\d+)/(\d+)\? Simplify your answer\.", q)
    if m:
        a, b, c, d = int(m[1]), int(m[2]), int(m[4]), int(m[5])
        v = Fraction(a, b) + Fraction(c, d) if m[3] == "+" else Fraction(a, b) - Fraction(c, d)
        return fmt_fraction(v)
    m = re.fullmatch(r"Count the dots: ((?:● ?)+)", q)
    if m:
        return str(m[1].count("●"))
    m = re.fullmatch(r"Find the roots of x\^2 ([+-]) (\d+)x ([+-]) (\d+) = 0\.", q)
    if m:
        b = int(m[2]) * (1 if m[1] == "+" else -1)
        c = int(m[4]) * (1 if m[3] == "+" else -1)
        disc = b * b - 4 * c
        if disc < 0:
            return None
        s = math.isqrt(disc)
        if s * s != disc:
            return None
        r1, r2 = sorted([Fraction(-b - s, 2), Fraction(-b + s, 2)])
        if r1 == r2:
            return f"x = {fmt_fraction(r1)}"
        return f"x = {fmt_fraction(r1)} or x = {fmt_fraction(r2)}"
    m = re.fullmatch(r"What number comes next\? ([\d, \-]+), \?", q)
    if m:
        nums = [int(x) for x in m[1].split(",")]
        diffs = {b - a for a, b in zip(nums, nums[1:])}
        if len(diffs) == 1:
            return str(nums[-1] + diffs.pop())
        ratios = {Fraction(b, a) for a, b in zip(nums, nums[1:]) if a}
        if len(ratios) == 1:
            return fmt_fraction(nums[-1] * ratios.pop())
        return None
    return None
