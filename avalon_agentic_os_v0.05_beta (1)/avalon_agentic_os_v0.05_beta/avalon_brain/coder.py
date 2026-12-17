"""
coder.py - Avalon's own code engine (no AI model).

  * a library of Python templates matched to requests with its own search engine
  * every generated snippet is RUN with a built-in test and checked against the
    expected output before Avalon shows it (it proves its code works)
  * checks your code for syntax errors, runs it, and explains failures
  * add your own with Coder.register(...)

IMPORTANT: free-form code generation ("write anything I describe") needs a trained
language model. Without one, Avalon writes what its templates cover and can run,
check and debug any Python you give it.
"""

from __future__ import annotations

import ast
import keyword
import re
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

from language import TfidfIndex, content_tokens

GENERIC = set("write function program script code python create make generate give show algorithm class "
              "method snippet called named check implement build".split())


def _stem(w: str) -> str:
    if w.endswith("ing") and len(w) > 5:
        return w[:-3]
    if w.endswith("s") and not w.endswith("ss") and len(w) > 3:
        return w[:-1]
    return w


def _analyze(text: str) -> list[str]:
    return [_stem(t) for t in content_tokens(text) if t not in GENERIC]


@dataclass
class Template:
    id: str
    fn: str            # default function / class name
    keywords: str
    code: str          # {fn} is replaced with the chosen name
    demo: str          # test code (uses {fn})
    expect: str        # exact expected stdout of the demo
    description: str


TEMPLATES: list[Template] = [
    Template("fibonacci", "fibonacci", "fibonacci sequence nth number series",
             'def {fn}(n):\n    """Return the n-th Fibonacci number (0-indexed)."""\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n',
             "print([{fn}(i) for i in range(10)])", "[0, 1, 1, 2, 3, 5, 8, 13, 21, 34]",
             "n-th Fibonacci number, iteratively (fast, no recursion limit)"),
    Template("factorial", "factorial", "factorial product multiply integers n!",
             'def {fn}(n):\n    """Return n! (n factorial)."""\n    if n < 0:\n        raise ValueError("n must be non-negative")\n    result = 1\n    for i in range(2, n + 1):\n        result *= i\n    return result\n',
             "print({fn}(10))", "3628800", "factorial of n"),
    Template("is_prime", "is_prime", "prime number primality test check divisible",
             'def {fn}(n):\n    """Return True if n is a prime number."""\n    if n < 2:\n        return False\n    if n % 2 == 0:\n        return n == 2\n    i = 3\n    while i * i <= n:\n        if n % i == 0:\n            return False\n        i += 2\n    return True\n',
             "print({fn}(97), {fn}(100))", "True False", "primality test"),
    Template("primes_up_to", "primes_up_to", "primes sieve eratosthenes list all primes up to limit",
             'def {fn}(limit):\n    """Return all primes <= limit (Sieve of Eratosthenes)."""\n    if limit < 2:\n        return []\n    sieve = [True] * (limit + 1)\n    sieve[0] = sieve[1] = False\n    for i in range(2, int(limit ** 0.5) + 1):\n        if sieve[i]:\n            for j in range(i * i, limit + 1, i):\n                sieve[j] = False\n    return [i for i, is_p in enumerate(sieve) if is_p]\n',
             "print({fn}(30))", "[2, 3, 5, 7, 11, 13, 17, 19, 23, 29]", "Sieve of Eratosthenes"),
    Template("reverse_string", "reverse_string", "reverse string text backwards flip characters",
             'def {fn}(s):\n    """Return the string reversed."""\n    return s[::-1]\n',
             'print({fn}("avalon"))', "nolava", "reverse a string"),
    Template("is_palindrome", "is_palindrome", "palindrome string same forwards backwards word phrase",
             'def {fn}(text):\n    """True if text reads the same both ways (ignoring case and punctuation)."""\n    cleaned = [c.lower() for c in text if c.isalnum()]\n    return cleaned == cleaned[::-1]\n',
             'print({fn}("A man, a plan, a canal: Panama"), {fn}("avalon"))', "True False", "palindrome check"),
    Template("fizzbuzz", "fizzbuzz", "fizzbuzz fizz buzz divisible by 3 and 5",
             'def {fn}(n):\n    """Return the FizzBuzz list for 1..n."""\n    out = []\n    for i in range(1, n + 1):\n        if i % 15 == 0:\n            out.append("FizzBuzz")\n        elif i % 3 == 0:\n            out.append("Fizz")\n        elif i % 5 == 0:\n            out.append("Buzz")\n        else:\n            out.append(str(i))\n    return out\n',
             "print({fn}(15)[-1], {fn}(15)[2])", "FizzBuzz Fizz", "FizzBuzz"),
    Template("binary_search", "binary_search", "binary search sorted list find index target logarithmic",
             'def {fn}(items, target):\n    """Return the index of target in a sorted list, or -1."""\n    lo, hi = 0, len(items) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if items[mid] == target:\n            return mid\n        if items[mid] < target:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return -1\n',
             "print({fn}([1, 3, 5, 7, 9, 11], 7), {fn}([1, 3, 5], 4))", "3 -1", "binary search"),
    Template("quicksort", "quicksort", "sort sorting quicksort order list ascending arrange",
             'def {fn}(items):\n    """Return a sorted copy of items (quicksort)."""\n    if len(items) <= 1:\n        return list(items)\n    pivot = items[len(items) // 2]\n    left = [x for x in items if x < pivot]\n    middle = [x for x in items if x == pivot]\n    right = [x for x in items if x > pivot]\n    return {fn}(left) + middle + {fn}(right)\n',
             "print({fn}([5, 2, 9, 1, 5, 6]))", "[1, 2, 5, 5, 6, 9]", "quicksort"),
    Template("gcd", "gcd", "gcd greatest common divisor euclid euclidean",
             'def {fn}(a, b):\n    """Greatest common divisor (Euclid\'s algorithm)."""\n    while b:\n        a, b = b, a % b\n    return abs(a)\n',
             "print({fn}(48, 18))", "6", "greatest common divisor"),
    Template("word_count", "word_count", "word count frequency occurrences text words how many times",
             'import re\nfrom collections import Counter\n\n\ndef {fn}(text):\n    """Return a dict of word -> number of occurrences."""\n    return dict(Counter(re.findall(r"[a-z\']+", text.lower())))\n',
             'print({fn}("the cat and the hat"))', "{'the': 2, 'cat': 1, 'and': 1, 'hat': 1}", "word frequencies"),
    Template("count_vowels", "count_vowels", "count vowels letters aeiou string",
             'def {fn}(text):\n    """Count the vowels in text."""\n    return sum(1 for c in text.lower() if c in "aeiou")\n',
             'print({fn}("Avalon"))', "3", "count vowels"),
    Template("flatten", "flatten", "flatten nested list lists inside lists recursive",
             'def {fn}(nested):\n    """Flatten arbitrarily nested lists into one list."""\n    flat = []\n    for item in nested:\n        if isinstance(item, list):\n            flat.extend({fn}(item))\n        else:\n            flat.append(item)\n    return flat\n',
             "print({fn}([1, [2, [3, 4]], 5]))", "[1, 2, 3, 4, 5]", "flatten nested lists"),
    Template("average", "average", "average mean list of numbers sum divide",
             'def {fn}(numbers):\n    """Arithmetic mean of a non-empty list of numbers."""\n    if not numbers:\n        raise ValueError("need at least one number")\n    return sum(numbers) / len(numbers)\n',
             "print({fn}([1, 2, 3, 4]))", "2.5", "mean of a list"),
    Template("celsius_to_fahrenheit", "celsius_to_fahrenheit", "celsius fahrenheit temperature convert degrees",
             'def {fn}(celsius):\n    """Convert degrees Celsius to Fahrenheit."""\n    return celsius * 9 / 5 + 32\n',
             "print({fn}(100))", "212.0", "temperature conversion"),
    Template("stack", "Stack", "stack lifo push pop peek data structure",
             'class {fn}:\n    """A last-in, first-out stack."""\n\n    def __init__(self):\n        self._items = []\n\n    def push(self, item):\n        self._items.append(item)\n\n    def pop(self):\n        if not self._items:\n            raise IndexError("pop from empty stack")\n        return self._items.pop()\n\n    def peek(self):\n        if not self._items:\n            raise IndexError("peek at empty stack")\n        return self._items[-1]\n\n    def __len__(self):\n        return len(self._items)\n',
             "s = {fn}()\ns.push(1)\ns.push(2)\nprint(s.pop(), len(s))", "2 1", "stack data structure"),
    Template("read_csv", "read_csv", "read csv file rows dictionaries spreadsheet parse load",
             'import csv\n\n\ndef {fn}(path):\n    """Read a CSV file into a list of dicts (one per row)."""\n    with open(path, newline="", encoding="utf-8") as fh:\n        return list(csv.DictReader(fh))\n',
             'import os, tempfile\np = os.path.join(tempfile.mkdtemp(), "t.csv")\nwith open(p, "w") as fh:\n    fh.write("a,b\\n1,2\\n3,4\\n")\nprint({fn}(p))',
             "[{'a': '1', 'b': '2'}, {'a': '3', 'b': '4'}]", "read a CSV file"),
]


# ─────────────────────────────── sandboxed runner ─────────────────────────

def _limits():  # best-effort resource limits on Linux/macOS
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_CPU, (20, 20))
        resource.setrlimit(resource.RLIMIT_FSIZE, (10_000_000, 10_000_000))
    except Exception:
        pass


@dataclass
class RunResult:
    ok: bool
    stdout: str
    stderr: str
    timed_out: bool = False


def run_python(code: str, timeout: int = 15) -> RunResult:
    """Runs code in a separate Python process with a time limit.

    This is process isolation, NOT a security sandbox. Before letting untrusted
    people use Avalon, run it inside a container or VM.
    """
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / "main.py"
        path.write_text(code, encoding="utf-8")
        try:
            r = subprocess.run([sys.executable, "-I", str(path)], capture_output=True, text=True,
                               timeout=timeout, cwd=d, preexec_fn=_limits if sys.platform != "win32" else None)
        except subprocess.TimeoutExpired:
            return RunResult(False, "", f"Timed out after {timeout} seconds", True)
    return RunResult(r.returncode == 0, r.stdout[-6000:], r.stderr[-3000:])


_HINTS = {
    "ZeroDivisionError": "something is being divided by zero",
    "NameError": "a name is used that was never defined (typo, or used before it was created)",
    "TypeError": "a value of the wrong type was used (e.g. adding text to a number)",
    "ValueError": "a function received the right type of value but an unacceptable one",
    "IndexError": "a list position was used that doesn't exist",
    "KeyError": "a dictionary key was used that isn't in the dictionary",
    "AttributeError": "something was asked for that the object doesn't have",
    "ImportError": "a module could not be imported",
    "ModuleNotFoundError": "a module could not be imported (not installed?)",
    "RecursionError": "a function keeps calling itself without stopping",
    "FileNotFoundError": "a file or folder doesn't exist at that path",
    "IndentationError": "the indentation is inconsistent",
}


def check_syntax(code: str) -> str | None:
    try:
        ast.parse(code)
    except SyntaxError as e:
        where = f"line {e.lineno}" if e.lineno else "the code"
        snippet = f"\n    {e.text.strip()}" if e.text else ""
        return f"Syntax error on {where}: {e.msg}{snippet}"
    return None


def explain_error(stderr: str) -> str:
    lines = [l for l in stderr.strip().splitlines() if l.strip()]
    if not lines:
        return "The program failed without an error message."
    last = lines[-1]
    kind = last.split(":")[0].strip()
    line_no = re.findall(r'File ".*main\.py", line (\d+)', stderr)
    where = f" (line {line_no[-1]})" if line_no else ""
    hint = _HINTS.get(kind, "")
    return f"{last}{where}" + (f"\n  → Meaning: {hint}." if hint else "")


def extract_code(text: str) -> tuple[str | None, str]:
    """Returns (code, language) from a fenced block or 'run: <code>'."""
    m = re.search(r"```(\w*)\n(.*?)```", text, re.S)
    if m:
        return m.group(2), (m.group(1) or "python").lower()
    m = re.match(r"^\s*(?:run|execute|debug|check|test)\b[^:\n]*:\s*(.+)$", text, re.S | re.I)
    if m:
        return m.group(1).strip(), "python"
    return None, ""


class Coder:
    def __init__(self, timeout: int = 15):
        self.timeout = timeout
        self.templates = list(TEMPLATES)
        self._reindex()

    def _reindex(self) -> None:
        self.index = TfidfIndex(analyzer=_analyze)
        for t in self.templates:
            self.index.add(t.id, f"{t.keywords} {t.id.replace('_', ' ')}")

    def register(self, template: Template) -> None:
        """Teach Avalon a new snippet (keep {fn} as the name placeholder)."""
        self.templates.append(template)
        self._reindex()

    def find(self, request: str) -> Template | None:
        hits = self.index.search(request, k=1)
        if not hits:
            return None
        score, cov, tid = hits[0]
        if score < 0.2 or cov < 0.6:
            return None
        return next(t for t in self.templates if t.id == tid)

    def build(self, request: str) -> tuple[str, list[str]] | None:
        """Pick a template, run its self-test, and return a presentable answer."""
        t = self.find(request)
        if not t:
            return None
        name = t.fn
        m = re.search(r"\b(?:called|named|name it)\s+`?([A-Za-z_]\w*)`?", request)
        if m and m.group(1).isidentifier() and not keyword.iskeyword(m.group(1)):
            name = m.group(1)
        code = t.code.replace("{fn}", name)
        demo = t.demo.replace("{fn}", name)
        res = run_python(code + "\n\n" + demo, self.timeout)
        got = res.stdout.strip()
        steps = [f"Matched template '{t.id}' ({t.description})"]
        if res.ok and got == t.expect:
            steps.append(f"Ran my own test: output {got!r} matches the expected result")
            verdict = f"I ran it to check: `{demo.splitlines()[-1]}` → {got}"
        else:
            steps.append("WARNING: my self-test did not match; this template may be broken")
            verdict = f"(self-test mismatch: expected {t.expect!r}, got {got!r})"
        return f"Here's a Python implementation:\n\n```python\n{code}```\n{verdict}", steps

    def run(self, code: str) -> tuple[str, list[str]]:
        steps = []
        bad = check_syntax(code)
        if bad:
            steps.append("Checked syntax: found an error before running")
            return bad, steps
        steps.append("Checked syntax: valid")
        res = run_python(code, self.timeout)
        if res.timed_out:
            steps.append("Run: timed out")
            return f"The code ran longer than {self.timeout} seconds, so I stopped it. Possible infinite loop.", steps
        if res.ok:
            steps.append("Run: finished with no errors")
            out = res.stdout.strip()
            return ("Ran successfully. Output:\n" + out) if out else "Ran successfully (it printed nothing).", steps
        steps.append("Run: crashed")
        return "The code crashed:\n" + explain_error(res.stderr) + (f"\n\nOutput before the crash:\n{res.stdout.strip()}" if res.stdout.strip() else ""), steps
