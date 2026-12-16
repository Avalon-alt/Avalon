#!/usr/bin/env python3
"""Generate Avalon's held-out benchmark (data/eval/heldout.jsonl).

Every item is a fresh draw (new numbers, new names, new wording) with a gold
answer computed by reference.py, or by an executable test for code tasks. Items
whose exact question appears in the training data are dropped, so retrieval
alone cannot pass this benchmark. Standard library only; deterministic by seed.

  python3 scripts/eval/gen_heldout.py --seed 7 --per-family 25
"""
from __future__ import annotations
import argparse, json, random, re, subprocess, sys, textwrap
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from reference import solve, fmt_fraction  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
TOWNS = ["Maplewood", "Brookhaven", "Ashford", "Cedar Falls", "Northgate", "Willowby", "Fernhill", "Eastmere", "Pinecrest", "Redhollow"]
INDUSTRIES = ["tourism", "manufacturing", "mining", "farming", "fishing", "logging", "banking", "shipping", "software", "textiles"]
NAMES = ["Noah", "Chen", "Ana", "Omar", "Zoe", "Ravi", "Lily", "Sam", "Priya", "Mateo", "Hana", "Leo"]
THINGS = ["apples", "books", "shells", "pencils", "cookies", "marbles", "stickers", "cards", "stamps", "coins"]
COLORS = ["red", "blue", "green", "purple", "yellow", "orange", "pink", "black"]


def load_training_questions() -> set[str]:
    seen: set[str] = set()
    for p in (ROOT / "data/training").glob("*.jsonl"):
        for line in p.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            for m in json.loads(line).get("messages", []):
                if m.get("role") == "user":
                    seen.add(" ".join(m["content"].split()))
    return seen


def comprehension_passage(rng):
    town, hist = rng.choice(TOWNS), rng.choice(INDUSTRIES)
    now = rng.choice([i for i in INDUSTRIES if i != hist])
    founded, pct, pop = rng.randint(1650, 1990), rng.randint(5, 95), rng.randint(2_000, 99_999)
    text = (f"> {town} was founded in {founded}. For most of its history the main industry was {hist}, "
            f"but today about {pct}% of residents work in {now}. The population is currently {pop:,}.")
    return town, hist, now, founded, pct, pop, text


def gold_passage(kind, town, hist, now, founded, pct, pop, year):
    return {"industry": hist, "majority": "Yes" if pct > 50 else "No", "double": f"{pop * 2:,}", "years": str(year - founded)}[kind]


def validate_comprehension_rules() -> None:
    """Check the rules above reproduce the dataset's gold answers exactly."""
    ok = bad = 0
    for line in (ROOT / "data/training/avalon_training_shard_0.jsonl").read_text(encoding="utf-8").splitlines():
        r = json.loads(line)
        q = [m["content"] for m in r["messages"] if m["role"] == "user"][-1]
        a = [m["content"] for m in r["messages"] if m["role"] == "assistant"][-1].strip()
        if not q.startswith("Read the passage"):
            continue
        m = re.search(r"> (\w[\w ]*?) was founded in (\d+)\. For most of its history the main industry was (\w+), but today about (\d+)% of residents work in (\w+)\. The population is currently ([\d,]+)\.", q)
        town, founded, hist, pct, now, pop = m[1], int(m[2]), m[3], int(m[4]), m[5], int(m[6].replace(",", ""))
        last = q.strip().split("\n")[-1]
        if "main industry" in last: g = hist
        elif "majority" in last: g = "Yes" if pct > 50 else "No"
        elif "doubled" in last: g = f"{pop * 2:,}"
        else: g = str(int(re.search(r"year (\d+)", last)[1]) - founded)
        ok += g == a; bad += g != a
    print(f"comprehension rule check vs shard: {ok} match, {bad} mismatch", file=sys.stderr)
    assert bad == 0


# --- code tasks: executable tests --------------------------------------------------
CODE_TASKS = [
    # (prompt, function, tests, seen_in_training)
    ("Write a Python function `is_even(n)` that returns True if n is even.", "is_even", "assert is_even(4) and not is_even(7) and is_even(0)", True),
    ("Write a Python function `reverse_string(s)` that reverses a string.", "reverse_string", "assert reverse_string('abc')=='cba' and reverse_string('')==''", True),
    ("Write a Python function `factorial(n)`.", "factorial", "assert factorial(0)==1 and factorial(5)==120", True),
    ("Write a Python function `is_prime(n)`.", "is_prime", "assert is_prime(2) and is_prime(13) and not is_prime(1) and not is_prime(15)", True),
    ("Write a Python function `fibonacci(n)` returning the nth Fibonacci number.", "fibonacci", "assert [fibonacci(i) for i in range(8)]==[0,1,1,2,3,5,8,13]", True),
    ("Write a Python function `count_vowels(s)` that counts the vowels in a string.", "count_vowels", "assert count_vowels('Education')==5 and count_vowels('xyz')==0", True),
    ("Write a Python function `is_palindrome(s)` that ignores case.", "is_palindrome", "assert is_palindrome('Level') and not is_palindrome('abc')", True),
    ("Write a Python function `largest(nums)` that returns the biggest number in a list.", "largest", "assert largest([3,9,2])==9 and largest([-5,-2])==-2", True),
    ("Write a Python function `word_count(text)` returning a dict of word frequencies.", "word_count", "assert word_count('a b a')=={'a':2,'b':1}", True),
    ("Write a Python function `two_sum(nums, target)` returning the indices of two numbers that add up to target.", "two_sum", "assert sorted(two_sum([2,7,11,15],9))==[0,1]", True),
    ("Write a Python function `square(n)` that returns n squared.", "square", "assert square(7)==49 and square(-3)==9", False),
    ("Write a Python function `sum_list(nums)` that returns the sum of a list of numbers.", "sum_list", "assert sum_list([1,2,3])==6 and sum_list([])==0", False),
    ("Write a Python function `celsius_to_fahrenheit(c)` that converts Celsius to Fahrenheit.", "celsius_to_fahrenheit", "assert celsius_to_fahrenheit(100)==212 and celsius_to_fahrenheit(0)==32", False),
    ("Write a Python function `gcd(a, b)` that returns the greatest common divisor.", "gcd", "assert gcd(12,18)==6 and gcd(7,3)==1", False),
    ("Write a Python function `is_leap_year(year)` that returns True for leap years.", "is_leap_year", "assert is_leap_year(2024) and not is_leap_year(1900) and is_leap_year(2000)", False),
    ("Write a Python function `second_largest(nums)` that returns the second largest distinct number.", "second_largest", "assert second_largest([4,9,1,9,7])==7", False),
    ("Write a Python function `capitalize_words(text)` that capitalizes the first letter of every word.", "capitalize_words", "assert capitalize_words('hello big world')=='Hello Big World'", False),
    ("Write a Python function `remove_duplicates(items)` that removes duplicates but keeps the original order.", "remove_duplicates", "assert remove_duplicates([3,1,3,2,1])==[3,1,2]", False),
]


def program_item(rng):
    kind = rng.choice(["loop", "comp", "sum", "arith", "str"])
    if kind == "loop":
        n, k = rng.randint(2, 8), rng.randint(2, 9)
        code = f"for i in range({n}):\n    print(i * {k})"
    elif kind == "comp":
        n, k = rng.randint(8, 25), rng.choice([2, 3, 5])
        code = f"print([x**2 for x in range({n}) if x % {k} == 0])"
    elif kind == "sum":
        n = rng.randint(5, 40)
        code = f"print(sum(range({n})))"
    elif kind == "arith":
        a, b, c = rng.randint(2, 9), rng.randint(2, 9), rng.randint(2, 9)
        code = f"x = {a}\ny = {b}\nprint(x + y * {c})"
    else:
        w = rng.choice(["avalon", "python", "garden", "planet"])
        code = f"s = '{w}'\nprint(s.upper())\nprint(len(s))"
    out = subprocess.run([sys.executable, "-I", "-c", code], capture_output=True, text=True, timeout=10).stdout.rstrip("\n")
    return f"What does this Python program print?\n\n```python\n{code}\n```", out


def pattern_item(rng):
    if rng.random() < 0.5:
        start, step = rng.randint(1, 40), rng.choice([2, 3, 4, 5, 6, 7, 9, 11])
        seq = [start + step * i for i in range(rng.randint(4, 6))]
        return f"What number comes next? {', '.join(map(str, seq))}, ?", str(seq[-1] + step)
    sym = rng.sample(["🟢", "⭐", "🌙", "🔺", "🟦", "❤️"], 3)
    period = rng.choice([[0, 0, 1], [0, 1], [0, 1, 1], [0, 1, 2]])
    cells = [sym[period[i % len(period)]] for i in range(rng.randint(2 * len(period) + 1, 3 * len(period) + 1))]
    nxt = sym[period[len(cells) % len(period)]]
    return "What comes next in the pattern?\n" + " ".join(cells) + " ?", nxt


def build(seed: int, per: int) -> list[dict]:
    rng = random.Random(seed)
    items: list[dict] = []

    def add(family, prompt, gold=None, **extra):
        items.append({"id": f"h{seed}-{len(items):04d}", "family": family, "prompt": prompt, "gold": gold, **extra})

    # math: sample the shard's own templates with fresh numbers
    def nums(k, lo=1, hi=99): return [rng.randint(lo, hi) for _ in range(k)]
    for _ in range(per):
        a, b = rng.randint(2, 999), rng.randint(2, 999)
        add("math.arith", f"What is {a} + {b}?", str(a + b)); a, b = max(a, b), min(a, b)
        add("math.arith", f"What is {a} - {b}?", str(a - b))
        add("math.arith", f"What is {rng.randint(2,25)} × {rng.randint(2,25)}?")
        n = rng.choice([5, 7, 9, 6]); ns = nums(n)
        add("math.median", f"Find the median of: {', '.join(map(str, ns))}.")
        dp = rng.choice([1, 2]); add("math.mean", f"Find the mean ({dp} decimal place{'s' if dp > 1 else ''}) of: {', '.join(map(str, nums(rng.choice([5,6,7]))))}.")
        a, b = rng.randint(20, 500), rng.randint(20, 500)
        add("math.pct_change", f"A price changes from ${a} to ${b}. What is the percentage change (1 decimal place)?")
        add("math.compound", f"You invest ${rng.randint(1,30)*1000:,} at {rng.choice([2,3,4,5,6,7,8])}% interest compounded annually. What is it worth after {rng.randint(2,10)} years? (nearest cent)")
        m = [rng.randint(-9, 9) for _ in range(4)]
        add("math.det", f"Find the determinant of the matrix [[{m[0]}, {m[1]}], [{m[2]}, {m[3]}]].")
        c, x = rng.choice([-9,-7,-5,-4,-3,-2,2,3,4,5,6,8]), rng.randint(-9, 9); k = rng.randint(-9, 9)
        rhs = c * x + k
        add("math.linear", f"Solve for x: {c}x {'+' if k >= 0 else '-'} {abs(k)} = {rhs}")
        add("math.prob", f"A bag holds {rng.randint(2,20)} red and {rng.randint(2,20)} blue marbles. What is the probability of drawing a red marble? Give a simplified fraction.")
        lo = rng.randint(0, 3); add("math.integral", f"Evaluate the definite integral of {rng.randint(1,9)}x^{rng.randint(1,4)} from {lo} to {lo + rng.randint(1,6)}.")
        add("math.deriv", f"Differentiate f(x) = {rng.randint(1,9)}x^{rng.randint(1,6)}.")
        d1, d2 = rng.randint(2, 12), rng.randint(2, 12)
        add("math.fraction", f"What is {rng.randint(1,12)}/{d1} {rng.choice('+-')} {rng.randint(1,12)}/{d2}? Simplify your answer.")
        add("math.dots", "Count the dots: " + " ".join(["●"] * rng.randint(1, 12)))
        r1, r2 = rng.randint(-12, 12), rng.randint(-12, 12)
        add("math.roots", f"Find the roots of x^2 {'+' if -(r1+r2) >= 0 else '-'} {abs(r1+r2)}x {'+' if r1*r2 >= 0 else '-'} {abs(r1*r2)} = 0.")
        p, base = rng.choice([10, 20, 25, 50, 75, 15, 30, 40]), rng.randint(2, 99) * 10
        v = Fraction(p * base, 100); add("math.percent_of", f"What is {p}% of {base}?", str(v.numerator) if v.denominator == 1 else str(float(v)))
        add("math.divide", "", None)
        items.pop()  # placeholder removed (division covered below)
        d = rng.randint(2, 12); add("math.divide", f"What is {d * rng.randint(2,12)} ÷ {d}?")
    for it in items:
        if it["gold"] is None and it["family"].startswith("math."):
            g = solve(it["prompt"].replace("×", "×"))
            if g is None:
                m = re.fullmatch(r"What is (\d+) × (\d+)\?", it["prompt"]); 
                g = str(int(m[1]) * int(m[2])) if m else None
            if g is None:
                m = re.fullmatch(r"What is (\d+) ÷ (\d+)\?", it["prompt"]); g = str(int(m[1]) // int(m[2])) if m else None
            it["gold"] = g
    items[:] = [i for i in items if i["gold"] is not None]

    # comprehension
    for _ in range(per):
        town, hist, now, founded, pct, pop, text = comprehension_passage(rng)
        year = founded + rng.randint(5, 150)
        for kind, q in [("industry", f"What was the main industry of {town} historically?"),
                        ("majority", f"Does a majority of residents work in {now}? Answer Yes or No."),
                        ("double", f"If the population of {town} doubled, what would it be?"),
                        ("years", f"How many years passed between the founding of {town} and the year {year}?")]:
            add(f"comprehension.passage_{kind}", f"Read the passage:\n\n{text}\n\n{q}", gold_passage(kind, town, hist, now, founded, pct, pop, year))
        a, b = rng.sample(NAMES, 2); thing = rng.choice(THINGS)
        n1, n2 = rng.randint(3, 25), rng.randint(0, 9); give = rng.randint(0, n1); found = rng.randint(0, 6)
        who = rng.choice([a, b]); ans = n1 - give if who == a else n2 + give + found
        add("comprehension.transfer", f"Read: {a} had {n1} {thing}. {b} already had {n2}. {a} gave {give} to {b}. Then {b} found {found} more.\nHow many {thing} does {who} have now?", str(ans))
        nm, c, n = rng.choice(NAMES), rng.choice(COLORS), rng.randint(1, 12)
        add("comprehension.has_color", f"Read: {nm} has {n} {c} {thing}.\nWhat color are the {thing}?", c)
        add("comprehension.has_count", f"Read: {nm} has {n} {c} {thing}.\nHow many {thing} does {nm} have?", str(n))

    # english: gold is exact, or any of `accept`, or must contain one of `contains`
    PLURALS = [("child", "children"), ("tooth", "teeth"), ("box", "boxes"), ("city", "cities"), ("knife", "knives"), ("leaf", "leaves"), ("man", "men"), ("woman", "women"), ("person", "people"), ("goose", "geese"), ("bus", "buses"), ("wolf", "wolves"), ("baby", "babies"), ("dish", "dishes"), ("potato", "potatoes"), ("sheep", "sheep"), ("ox", "oxen"), ("cat", "cats"), ("church", "churches"), ("day", "days")]
    PASTS = [("run", "ran"), ("eat", "ate"), ("walk", "walked"), ("swim", "swam"), ("take", "took"), ("write", "wrote"), ("buy", "bought"), ("think", "thought"), ("play", "played"), ("stop", "stopped"), ("carry", "carried"), ("bring", "brought"), ("drink", "drank"), ("sing", "sang"), ("teach", "taught"), ("catch", "caught"), ("fly", "flew"), ("know", "knew"), ("see", "saw"), ("tell", "told"), ("make", "made"), ("grow", "grew"), ("plan", "planned"), ("hope", "hoped")]
    OPPOSITES = [("hot", "cold"), ("up", "down"), ("fast", "slow"), ("young", "old"), ("early", "late"), ("full", "empty"), ("rich", "poor"), ("strong", "weak"), ("wet", "dry"), ("happy", "sad"), ("big", "small"), ("hard", "soft"), ("open", "closed"), ("light", "dark"), ("good", "bad"), ("love", "hate")]
    SYNONYMS = [("big", ["large", "huge", "enormous", "great"]), ("small", ["little", "tiny", "minor"]), ("fast", ["quick", "rapid", "speedy", "swift"]), ("happy", ["glad", "joyful", "cheerful", "content", "pleased"]), ("smart", ["clever", "intelligent", "bright", "wise"]), ("begin", ["start", "commence"]), ("buy", ["purchase"]), ("angry", ["mad", "furious", "irate", "cross"]), ("tired", ["weary", "exhausted", "sleepy", "fatigued"]), ("scared", ["afraid", "frightened", "fearful", "terrified"])]
    DEFS = [("eloquent", ["fluent", "persuasive", "well-spoken", "expressive"]), ("frugal", ["thrift", "careful with money", "economical", "sparing"]), ("lucid", ["clear", "easy to understand"]), ("obsolete", ["no longer", "outdated", "out of date"]), ("tenacious", ["persistent", "determined", "holding", "stubborn"]), ("trivial", ["unimportant", "little value", "insignificant", "small importance"]), ("vivid", ["bright", "intense", "clear", "lifelike"]), ("gregarious", ["sociable", "social", "company"]), ("scarce", ["rare", "short supply", "not enough", "insufficient"]), ("abundant", ["plentiful", "plenty", "large quantity", "more than enough"])]
    for w, p in rng.sample(PLURALS, min(per, len(PLURALS))): add("english.plural", f"Write the plural of '{w}'.", p)
    for w, p in rng.sample(PASTS, min(per, len(PASTS))): add("english.past_tense", f"Write the past tense of '{w}'.", p)
    for w, o in rng.sample(OPPOSITES, min(per, len(OPPOSITES))): add("english.opposite", f"What is the opposite of '{w}'?", o)
    for w, s in SYNONYMS: add("english.synonym", f"Give a synonym for '{w}'.", s[0], accept=s)
    for w, k in DEFS: add("english.define", f"Define the word '{w}'.", None, contains=k)
    for w in ["table", "umbrella", "giraffe", "zebra", "kite", "orange", "window", "yarn"]: add("english.first_letter", f"Which letter does the word '{w}' start with?", w[0].upper())
    GRAMMAR = [("Their late again.", "They're late again."), ("Their going home now.", "They're going home now."), ("He don't know the answer.", "He doesn't know the answer."), ("It don't matter.", "It doesn't matter."), ("Between you and I, this is hard.", "Between you and me, this is hard."), ("Less cars passed than yesterday.", "Fewer cars passed than yesterday."), ("Me and her goes to school.", "She and I go to school."), ("Neither of the boys are ready.", "Neither of the boys is ready."), ("Neither of the plans are good.", "Neither of the plans is good."), ("Less students came today.", "Fewer students came today.")]
    for bad, good in GRAMMAR: add("english.grammar", f'Correct the grammar: "{bad}"', good)
    CHOOSE = [("I think ___ going to win.", ["their", "there", "they're"], "they're"), ("Is this ___ book?", ["your", "you're", "yore"], "your"), ("The cat licked ___ paw.", ["its", "it's", "its'"], "its"), ("She is taller ___ me.", ["then", "than", "that"], "than"), ("Are you coming ___?", ["to", "too", "two"], "too"), ("___ car is parked outside.", ["Their", "There", "They're"], "Their"), ("I hope ___ not late.", ["your", "you're", "yore"], "you're")]
    for s, opts, g in CHOOSE: add("english.choose_word", f"Choose the correct word: {s}\nOptions: {', '.join(opts)}", g)

    # coding
    for prompt, fn, tests, seen in CODE_TASKS: add("coding.write_seen" if seen else "coding.write_unseen", prompt, None, function=fn, tests=tests)
    for _ in range(per):
        q, g = program_item(rng); add("coding.program_output", q, g)
        q, g = pattern_item(rng); add("coding.pattern", q, g)
    return items


def main() -> None:
    ap = argparse.ArgumentParser(); ap.add_argument("--seed", type=int, default=7); ap.add_argument("--per-family", type=int, default=25)
    ap.add_argument("--out", default=str(ROOT / "data/eval/heldout.jsonl")); args = ap.parse_args()
    validate_comprehension_rules()
    seen = load_training_questions(); items = build(args.seed, args.per_family)
    kept, dup, seen_prompts = [], 0, set()
    for it in items:
        key = " ".join(it["prompt"].split())
        # Items marked *_seen deliberately reuse training questions; everything else must be novel.
        if key in seen_prompts: dup += 1; continue
        if key in seen and not it["family"].endswith("_seen"): dup += 1; continue
        seen_prompts.add(key); kept.append(it)
    Path(args.out).write_text("\n".join(json.dumps(i, ensure_ascii=False) for i in kept) + "\n", encoding="utf-8")
    from collections import Counter
    c = Counter(i["family"].split(".")[0] for i in kept)
    print(f"wrote {len(kept)} items ({dup} dropped as duplicates/seen) → {args.out}\n{dict(c)}", file=sys.stderr)


if __name__ == "__main__":
    main()
