"""
language.py - how Avalon understands English. Written from scratch.

  * tokenizer + TF-IDF search engine (finds the most relevant knowledge)
  * number words -> digits ("forty two" -> 42)
  * natural-language math: "what is 15% of 80", "solve 2x+3=11",
    "convert 5 km to miles", "multiply that by 3"
  * intent classifier: hand-written rules for clear cases + a Naive Bayes
    model (trained at startup on built-in examples) for everything else
"""

from __future__ import annotations

import math
import re
from collections import Counter, defaultdict

import mathengine as me

# ─────────────────────────────── tokens & search ──────────────────────────

STOP = set(
    "a an the and or but if of to in on at by for with about is are was were be been am i you "
    "he she it we they me my your our this that these those do does did what whats how why when "
    "where who which can could should would will just so as from not no please tell s t".split()
)


def tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def content_tokens(text: str) -> list[str]:
    return [t for t in tokenize(text) if t not in STOP and (len(t) > 1 or t.isdigit())]


class TfidfIndex:
    """A tiny search engine: add texts, then ask which ones best match a query."""

    def __init__(self, analyzer=content_tokens):
        self.analyzer = analyzer
        self.docs: list[tuple[object, Counter]] = []
        self._idf: dict[str, float] = {}
        self._vecs: list[tuple[object, dict[str, float], float]] = []
        self._dirty = True

    def add(self, key, text: str) -> None:
        self.docs.append((key, Counter(self.analyzer(text))))
        self._dirty = True

    def remove(self, key) -> None:
        self.docs = [d for d in self.docs if d[0] != key]
        self._dirty = True

    def _build(self) -> None:
        df: Counter = Counter()
        for _, c in self.docs:
            df.update(c.keys())
        n = len(self.docs)
        self._idf = {t: math.log((1 + n) / (1 + d)) + 1 for t, d in df.items()}
        self._vecs = []
        for key, c in self.docs:
            w = {t: tf * self._idf[t] for t, tf in c.items()}
            self._vecs.append((key, w, math.sqrt(sum(v * v for v in w.values())) or 1.0))
        self._dirty = False

    def search(self, query: str, k: int = 3) -> list[tuple[float, float, object]]:
        """Returns [(cosine_score, coverage, key)], best first.
        coverage = share of the query's (idf-weighted) words that the document contains."""
        if self._dirty:
            self._build()
        q = Counter(self.analyzer(query))
        if not q or not self._vecs:
            return []
        qw = {t: tf * self._idf.get(t, math.log(2 + len(self.docs)) + 1) for t, tf in q.items()}
        qnorm = math.sqrt(sum(v * v for v in qw.values())) or 1.0
        qtotal = sum(qw.values())
        out = []
        for key, w, dnorm in self._vecs:
            dot = sum(qw[t] * w[t] for t in qw if t in w)
            if dot > 0:
                cov = sum(qw[t] for t in qw if t in w) / qtotal
                out.append((dot / (qnorm * dnorm), cov, key))
        out.sort(key=lambda r: r[0], reverse=True)
        return out[:k]


# ─────────────────────────────── number words ─────────────────────────────

_UNITS = {w: i for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen "
    "fifteen sixteen seventeen eighteen nineteen".split())}
_TENS = {w: 10 * i for i, w in enumerate(
    "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()) if w != "_"}
_SCALES = {"thousand": 10 ** 3, "million": 10 ** 6, "billion": 10 ** 9}
_NUMW = "|".join(sorted([*_UNITS, *_TENS, *_SCALES, "hundred"], key=len, reverse=True))
_RUN = re.compile(rf"\b(?:{_NUMW})(?:[\s-]+(?:{_NUMW}))*\b", re.I)


def _run_value(words: list[str]) -> int:
    total = cur = 0
    for w in words:
        if w in _UNITS:
            cur += _UNITS[w]
        elif w in _TENS:
            cur += _TENS[w]
        elif w == "hundred":
            cur = (cur or 1) * 100
        else:
            total += (cur or 1) * _SCALES[w]
            cur = 0
    return total + cur


def words_to_digits(text: str) -> str:
    t = re.sub(r"\b(hundred|thousand|million|billion)\s+and\b", r"\1", text, flags=re.I)
    return _RUN.sub(lambda m: str(_run_value(re.split(r"[\s-]+", m.group(0).lower()))), t)


# ─────────────────────────────── math phrases ─────────────────────────────

_FILLER = re.compile(
    r"^(?:(?:please|hey|hi|ok|okay|avalon|can you|could you|would you)[,\s]+)*"
    r"(?:what(?:'s|s| is| are| would be)|calculate|compute|evaluate|solve|find|work out|"
    r"how much is|how much are|tell me|simplify|give me|determine)\b[:\s]*"
    r"(?:the\s+(?:value|result|answer|product|sum|difference|quotient)\s+of\s+|the answer to\s+)?",
    re.I,
)

_PHRASES = [
    (r"\braised to the power of\b|\bto the power of\b|\braised to\b", "^"),
    (r"\bmultiplied by\b|\btimes\b", "*"),
    (r"\bdivided by\b", "/"),
    (r"\bplus\b", "+"), (r"\bminus\b", "-"),
    (r"\bmodulo\b", " mod "),
    (r"\s*\bsquared\b", "^2"), (r"\s*\bcubed\b", "^3"),
]

R_ANAPHORA = re.compile(
    r"^(?:(?:now|then|and|next|ok|okay)\s+)*(?:please\s+)?"
    r"(?P<op>add|plus|subtract|minus|multiply|times|divide|halve|double|square|cube)"
    r"(?:\s+(?:it|that|the result|the answer|ans))?(?:\s+(?:by|to|from|with))?"
    r"(?:\s+(?P<n>-?\d+(?:\.\d+)?))?(?:\s+(?:to|from|by)\s+(?:it|that|the result|the answer|ans))?[\s?!.]*$"
)
R_UNITS = re.compile(
    r"^(?:convert\s+)?(?P<v>-?\d+(?:\.\d+)?)\s*(?P<a>[a-z]+)\s+(?:to|in|into|as)\s+(?P<b>[a-z]+)[\s?!.]*$")
R_HOWMANY = re.compile(
    r"^how many (?P<b>[a-z]+)\s+(?:are\s+)?(?:there\s+)?in\s+(?:an?\s+|1\s+)?(?P<v>-?\d+(?:\.\d+)?)?\s*(?P<a>[a-z]+)[\s?!.]*$")
R_PCT_OF = re.compile(r"(?P<p>\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(?P<n>\d+(?:\.\d+)?)")
R_PCT_IS = re.compile(r"(?P<a>\d+(?:\.\d+)?)\s+is\s+what\s+(?:%|percent(?:age)?)\s+of\s+(?P<b>\d+(?:\.\d+)?)")
R_PCT_CHANGE = re.compile(r"percent(?:age)?\s+(?:change|increase|decrease)\s+from\s+(?P<a>-?\d+(?:\.\d+)?)\s+to\s+(?P<b>-?\d+(?:\.\d+)?)")
R_PCT_ADJ = re.compile(
    r"(?P<dir>increase|decrease|reduce|discount|raise|cut)\s+(?P<n>\d+(?:\.\d+)?)\s+by\s+(?P<p>\d+(?:\.\d+)?)\s*(?:%|percent)")
R_STATS = re.compile(
    r"(?P<fn>mean|average|median|mode|standard deviation|std ?dev|std|variance|sum|total|range|minimum|maximum|min|max)"
    r"\s+of\s+(?P<rest>.+)")
R_DERIV = re.compile(r"derivative of\s+(?P<f>.+?)\s+(?:at|when)\s+(?:[a-z]\s*=\s*)?(?P<x>-?\d+(?:\.\d+)?)")
R_INTEG = re.compile(r"(?:integrate|integral of)\s+(?P<f>.+?)\s+from\s+(?P<a>-?\d+(?:\.\d+)?)\s+to\s+(?P<b>-?\d+(?:\.\d+)?)")


def strip_filler(t: str) -> str:
    for _ in range(3):
        t2 = _FILLER.sub("", t).strip()
        if t2 == t:
            break
        t = t2
    return t


def extract_math(text: str) -> str | None:
    """Turn an English sentence into a math expression, or None if it isn't math."""
    t = words_to_digits(text.lower()).strip()
    t = t.replace("×", "*").replace("÷", "/").replace("−", "-")
    t = strip_filler(t)
    for pat, rep in _PHRASES:
        t = re.sub(pat, rep, t)
    t = re.sub(r"square root of\s+(\d+(?:\.\d+)?|\([^)]*\))", r"sqrt(\1)", t)
    t = re.sub(r"cube root of\s+(\d+(?:\.\d+)?|\([^)]*\))", r"cbrt(\1)", t)
    t = re.sub(r"(?<=\d)\s*x\s*(?=\d)", "*", t)
    t = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", t)
    t = re.sub(r"=\s*\??\s*$", "", t)
    t = re.sub(r"[?!]+\s*$", "", t).strip()
    t = re.sub(r"\.\s*$", "", t).strip()
    try:
        toks = me.tokenize(t)
    except me.MathError:
        return None
    if not toks:
        return None
    for kind, val in toks:
        if kind == "id" and not (len(val) == 1 or val in me.FUNCS or val in me.CONSTS or val in ("ans", "mod")):
            return None
    has_number = any(k == "num" for k, _ in toks)
    has_structure = any((k == "op" and v in "+-*/^!%=(") or v in ("//", "mod") or (k == "id" and v in me.FUNCS)
                        for k, v in toks)
    if not has_structure or not (has_number or any(k == "id" for k, _ in toks)):
        return None
    if len(toks) == 2 and toks[0] == ("op", "-"):  # just a negative number
        return None
    return t


def math_probe(text: str, has_ans: bool = False) -> dict | None:
    """If the text is a math request, say which kind and pull out the pieces."""
    low = words_to_digits(text.lower()).strip()
    core = strip_filler(low)
    core = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", core)

    if has_ans:
        m = R_ANAPHORA.match(low)
        if m:
            return {"kind": "anaphora", **m.groupdict()}
    m = R_UNITS.match(core)
    if m and me.unit_known(m["a"]) and me.unit_known(m["b"]):
        return {"kind": "units", **m.groupdict()}
    m = R_HOWMANY.match(low)
    if m and me.unit_known(m["a"]) and me.unit_known(m["b"]):
        return {"kind": "units", "v": m["v"] or "1", "a": m["a"], "b": m["b"]}
    for kind, rx in (("pct_adj", R_PCT_ADJ), ("pct_of", R_PCT_OF), ("pct_is", R_PCT_IS), ("pct_change", R_PCT_CHANGE)):
        m = rx.search(core)
        if m:
            return {"kind": kind, **m.groupdict()}
    m = R_DERIV.search(core)
    if m:
        return {"kind": "derivative", **m.groupdict()}
    m = R_INTEG.search(core)
    if m:
        return {"kind": "integral", **m.groupdict()}
    m = R_STATS.search(core)
    if m and re.search(r"\d", m["rest"]):
        nums = [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", m["rest"])]
        return {"kind": "stats", "fn": m["fn"], "nums": nums}
    expr = extract_math(text)
    if expr:
        return {"kind": "equation" if "=" in expr else "expr", "expr": expr}
    return None


# ─────────────────────────────── intent classifier ────────────────────────

R_CODE_RUN = re.compile(r"```|^\s*(?:run|execute|debug|check|test)\b[^\n]*\b(?:code|script|this|program)\b|^\s*(?:run|execute)\s*:", re.I)
R_REMEMBER = re.compile(
    r"^\s*(?:please\s+)?(?:remember|memorize|note)\b(?:\s+that)?|^\s*my name is\b|"
    r"^\s*i\s+(?:am called|like|love|prefer|hate|live in|work (?:at|as|in|for)|am (?:a|an|from))\b", re.I)
R_TEACH = re.compile(r"^\s*(?:learn|teach|fact|know)\s*(?:that|:)\s*", re.I)
R_FORGET = re.compile(r"^\s*forget\b", re.I)
R_RESEARCH = re.compile(
    r"^\s*(?:please\s+)?(?:research|look up|lookup|search(?:\s+for|\s+the web for)?|find out(?:\s+about)?|google|investigate)\b", re.I)
R_CODE_WRITE = re.compile(
    r"\b(?:write|make|create|generate|code|build|give me|show me|implement)\b.*\b(?:function|program|script|code|class|algorithm|snippet|method)\b|"
    r"\bhow (?:do|can|would) (?:i|you)\b.*\b(?:in|using|with) python\b|^\s*implement\b", re.I)
R_RECALL = re.compile(
    r"\bwhat (?:do you (?:remember|know) about me)\b|\bwhat(?:'s| is| was) my\b|\bdo you remember\b|\bwho am i\b|\bwhat did i (?:tell|say)", re.I)
R_YESNO = re.compile(r"^\s*(?:is|are)\s+(?!you\b)\w+", re.I)
R_GREET = re.compile(r"^\s*(?:hi|hello|hey|yo|howdy|good (?:morning|afternoon|evening|night)|thanks|thank you|bye|goodbye|see you)\b", re.I)

TRAINING = {
    "smalltalk": [
        "hello there", "hi avalon", "how are you", "who are you", "what is your name", "what can you do",
        "thanks a lot", "thank you", "good morning", "goodbye see you later", "are you a robot",
        "tell me about yourself", "help me", "what are your abilities", "are you alive", "how do you work"],
    "knowledge": [
        "what is photosynthesis", "who is the president of france", "where is paris", "why is the sky blue",
        "how does a car engine work", "explain gravity to me", "define democracy", "is a whale a mammal", "are dogs mammals", "is a sparrow a bird",
        "tell me about the moon", "what is the capital of japan", "who invented the telephone",
        "when did world war two end", "what causes rain", "how many planets are there", "what does dna stand for"],
    "code_write": [
        "write a function to sort a list", "how do i reverse a string in python", "create a program that counts words",
        "generate code for fibonacci", "give me a python script to read a file", "show me an algorithm for binary search",
        "make a class for a stack", "implement quicksort", "code for checking primes"],
    "research": [
        "research black holes", "look up the history of rome", "search for quantum computing",
        "find out about the roman empire", "investigate climate change", "google the tallest mountain"],
    "remember": [
        "remember that i like tea", "my name is sam", "note that my birthday is in may", "i work as a nurse",
        "i live in ohio", "memorize my favorite color is green"],
    "recall": [
        "what is my name", "what do you remember about me", "do you remember my favorite color", "who am i",
        "what did i tell you about my job"],
}


class IntentClassifier:
    """Rules first (clear signals), then Naive Bayes trained on TRAINING at startup."""

    def __init__(self):
        self.prior: dict[str, float] = {}
        self.counts: dict[str, Counter] = defaultdict(Counter)
        self.totals: dict[str, int] = {}
        self.vocab: set[str] = set()
        n_total = sum(len(v) for v in TRAINING.values())
        for label, examples in TRAINING.items():
            self.prior[label] = math.log(len(examples) / n_total)
            for ex in examples:
                toks = self._features(ex)
                self.counts[label].update(toks)
                self.vocab.update(toks)
            self.totals[label] = sum(self.counts[label].values())

    @staticmethod
    def _features(text: str) -> list[str]:
        toks = tokenize(text)
        return toks + [f"{a}_{b}" for a, b in zip(toks, toks[1:])]

    def _nb(self, text: str) -> tuple[str, float]:
        feats = [f for f in self._features(text) if f in self.vocab]
        if not feats:
            return "knowledge", 0.3
        scores = {}
        for label in self.prior:
            s = self.prior[label]
            for f in feats:
                s += math.log((self.counts[label][f] + 1) / (self.totals[label] + len(self.vocab)))
            scores[label] = s
        best = max(scores, key=scores.get)
        z = sum(math.exp(v - scores[best]) for v in scores.values())
        return best, 1 / z

    def classify(self, text: str, probe: dict | None) -> tuple[str, float, str]:
        if R_CODE_RUN.search(text):
            return "code_run", 0.99, "code block / run request"
        if probe:
            return "math", 0.97, f"math pattern ({probe['kind']})"
        for intent, rx, why in (
            ("teach", R_TEACH, "'learn/teach that ...'"),
            ("forget", R_FORGET, "'forget ...'"),
            ("research", R_RESEARCH, "'research/look up ...'"),
            ("recall", R_RECALL, "asks about the user's own facts"),
            ("remember", R_REMEMBER, "'remember ...' or a statement about the user"),
            ("code_write", R_CODE_WRITE, "asks for code to be written"),
            ("knowledge", R_YESNO, "yes/no question about facts"),
            ("smalltalk", R_GREET, "greeting / thanks"),
        ):
            if rx.search(text):
                return intent, 0.93, why
        label, conf = self._nb(text)
        return label, conf, "statistical classifier"
