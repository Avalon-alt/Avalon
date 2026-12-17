"""
knowledge.py - what Avalon knows, and how it reasons over it.

KnowledgeBase
  * stores sentences it has been taught or has researched (searchable with TF-IDF)
  * extracts simple facts ("a dog is a mammal") into a logic graph
  * can chain facts: dog -> mammal -> animal  =>  "Yes, a dog is an animal"
UserMemory
  * remembers things about the user (name, preferences, notes)
"""

from __future__ import annotations

import json
import os
import re
from collections import deque
from dataclasses import dataclass, field

from language import TfidfIndex, content_tokens

# ─────────────────────────────── helpers ──────────────────────────────────

_KEEP = {"species", "series", "news", "bus", "gas", "physics", "mathematics", "analysis", "chess"}


def _singular(word: str) -> str:
    if word in _KEEP or len(word) <= 3 or word.endswith(("ss", "us", "is")):
        return word
    if word.endswith("ies"):
        return word[:-3] + "y"
    if word.endswith(("ches", "shes", "xes", "ses")):
        return word[:-2]
    if word.endswith("s"):
        return word[:-1]
    return word


def norm(term: str) -> str:
    """Normalize a phrase for matching: lowercase, no articles, singular last word."""
    words = re.sub(r"^(?:an?|the)\s+", "", term.lower().strip(" .,!?")).split()
    if words:
        words[-1] = _singular(words[-1])
    return " ".join(words)


def plain(term: str) -> str:
    return re.sub(r"^(?:an?|the)\s+", "", term.lower().strip(" .,!?"))


def article(word: str) -> str:
    return "an" if word[:1] in "aeiou" else "a"


def split_sentences(text: str) -> list[str]:
    out = []
    for chunk in re.split(r"\n+", text.strip()):
        out += [s.strip() for s in re.split(r"(?<=[.!?])\s+", chunk) if len(s.strip()) > 2]
    return out


_T = r"(?P<s>[\w'-]+(?:\s[\w'-]+){0,3})"
_O = r"(?P<o>[\w'-]+(?:\s[\w'-]+){0,3})"
_PATTERNS = [
    ("capital_of", re.compile(rf"^{_T}\s+(?:is|are)\s+the\s+capital\s+(?:city\s+)?of\s+(?P<o>[\w' -]+?)[.!]?$", re.I)),
    ("is_a", re.compile(rf"^{_T}\s+is\s+(?:a|an)\s+{_O}[.!]?$", re.I)),
    ("is_a", re.compile(rf"^{_T}\s+are\s+{_O}[.!]?$", re.I)),
    ("has", re.compile(rf"^{_T}\s+(?:has|have)\s+(?:a\s+|an\s+)?(?P<o>[\w' ,-]+?)[.!]?$", re.I)),
]


def extract_triples(sentence: str) -> list[dict]:
    s = sentence.strip()
    for rel, rx in _PATTERNS:
        m = rx.match(s)
        if m:
            return [{"s": norm(m["s"]), "r": rel, "o": norm(m["o"]),
                     "sd": plain(m["s"]), "od": plain(m["o"]), "text": s}]
    return []


# ─────────────────────────────── knowledge base ───────────────────────────

@dataclass
class Answer:
    text: str
    confidence: float
    steps: list[str] = field(default_factory=list)


class KnowledgeBase:
    def __init__(self, path: str | None = None):
        self.path = path
        self.sentences: list[dict] = []
        self.triples: list[dict] = []
        self.index = TfidfIndex()
        self._seen: set[str] = set()
        if path and os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                data = json.load(fh)
            for s in data.get("sentences", []):
                self._add_sentence(s["text"], s["source"])
            self.triples = data.get("triples", [])

    # storing ---------------------------------------------------------------
    def _add_sentence(self, text: str, source: str) -> bool:
        key = text.lower()
        if key in self._seen:
            return False
        self._seen.add(key)
        self.sentences.append({"text": text, "source": source})
        self.index.add(len(self.sentences) - 1, text)
        return True

    def add_text(self, text: str, source: str = "user") -> int:
        added = 0
        for sent in split_sentences(text):
            if self._add_sentence(sent, source):
                added += 1
                self.triples += extract_triples(sent)
        return added

    def save(self) -> None:
        if self.path:
            with open(self.path, "w", encoding="utf-8") as fh:
                json.dump({"sentences": self.sentences, "triples": self.triples}, fh, ensure_ascii=False)

    def __len__(self) -> int:
        return len(self.sentences)

    # logic -----------------------------------------------------------------
    def _display(self, n: str) -> str:
        for t in self.triples:
            if t["s"] == n:
                return t["sd"]
            if t["o"] == n:
                return t["od"]
        return n

    def isa_path(self, a: str, b: str) -> list[str] | None:
        """Breadth-first search through 'is a' facts: returns the chain a -> ... -> b."""
        edges: dict[str, list[str]] = {}
        for t in self.triples:
            if t["r"] == "is_a":
                edges.setdefault(t["s"], []).append(t["o"])
        queue, seen = deque([[a]]), {a}
        while queue:
            path = queue.popleft()
            if path[-1] == b and len(path) > 1:
                return path
            for nxt in edges.get(path[-1], []):
                if nxt not in seen:
                    seen.add(nxt)
                    queue.append(path + [nxt])
        return None

    def _ancestors(self, a: str) -> list[str]:
        chain, cur, seen = [], a, {a}
        while True:
            nxt = next((t["o"] for t in self.triples if t["r"] == "is_a" and t["s"] == cur and t["o"] not in seen), None)
            if not nxt:
                return chain
            chain.append(nxt)
            seen.add(nxt)
            cur = nxt

    # answering -------------------------------------------------------------
    def ask(self, question: str) -> Answer | None:
        q = question.strip().rstrip("?!. ").lower()
        steps: list[str] = []

        # 1. "is a dog an animal?" / "are dogs animals?"  -> chain of reasoning
        m = (re.match(r"^(?:is|are)\s+(?:(?:an?|the)\s+)?(?P<s>.+?)\s+(?:an?|the)\s+(?P<o>.+)$", q)
             or re.match(r"^are\s+(?P<s>\w+)\s+(?P<o>\w+)$", q))
        if m:
            s, o = norm(m["s"]), norm(m["o"])
            path = self.isa_path(s, o)
            if path:
                chain = " → ".join(self._display(p) for p in path)
                steps.append(f"Logic: chained known facts {chain}")
                links = ", and ".join(f"{article(self._display(a))} {self._display(a)} is {article(self._display(b))} {self._display(b)}"
                                      for a, b in zip(path, path[1:]))
                return Answer(f"Yes. {links[0].upper() + links[1:]}.", 0.95, steps)
            back = self.isa_path(o, s)
            if back:
                steps.append("Logic: found the relationship in the opposite direction")
                return Answer(f"Not exactly. It's the other way around: {' → '.join(self._display(p) for p in back)}.", 0.8, steps)
            if any(t["s"] == s for t in self.triples):
                return Answer(f"I can't derive that from what I know about {self._display(s)}.", 0.4, steps)

        # 2. "what is the capital of X"
        m = re.search(r"capital (?:city )?of (?P<x>.+)$", q)
        if m:
            x = norm(m["x"])
            for t in self.triples:
                if t["r"] == "capital_of" and t["o"] == x:
                    steps.append("Logic: matched a stored 'capital of' fact")
                    return Answer(t["text"], 0.95, steps)
            return None

        # 3. "what is a dog" -> definition from the logic graph
        m = re.match(r"^(?:what|who)(?:'s| is| are| was)\s+(?:(?:an?|the)\s+)?(?P<x>[\w' -]+)$", q)
        if m:
            x = norm(m["x"])
            chain = self._ancestors(x)
            if chain:
                d = self._display
                text = f"{article(d(x)).capitalize()} {d(x)} is {article(d(chain[0]))} {d(chain[0])}"
                for a in chain[1:]:
                    text += f", which is {article(d(a))} {d(a)}"
                steps.append("Logic: followed 'is a' facts upward")
                extras = [t["text"] for t in self.triples if t["s"] == x and t["r"] == "has"]
                return Answer(text + "." + ("".join(" " + e for e in extras[:2])), 0.9, steps)

        # 4. general retrieval: find the most relevant sentence
        hits = self.index.search(question, k=3)
        if not hits:
            return None
        score, cov, idx = hits[0]
        n_terms = len(set(content_tokens(question)))
        if score < 0.2 or (n_terms >= 2 and cov < 0.7):
            return None
        sent = self.sentences[idx]
        steps.append(f"Search: best matching fact (relevance {score:.0%}, source: {sent['source']})")
        text = sent["text"]
        if len(hits) > 1 and hits[1][0] >= 0.75 * score and hits[1][1] >= 0.7:
            other = self.sentences[hits[1][2]]["text"]
            if other != text:
                text += " " + other
        return Answer(text, min(0.9, score + 0.3), steps)


# ─────────────────────────────── user memory ──────────────────────────────

_SECOND = {"my": "your", "i": "you", "me": "you", "mine": "yours", "i'm": "you're", "am": "are", "myself": "yourself"}


def second_person(text: str) -> str:
    return re.sub(r"[\w']+", lambda m: _SECOND.get(m.group(0).lower(), m.group(0)), text)


class UserMemory:
    def __init__(self, path: str | None = None):
        self.path = path
        self.name: str | None = None
        self.notes: list[str] = []
        self.index = TfidfIndex()
        if path and os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                d = json.load(fh)
            self.name, self.notes = d.get("name"), d.get("notes", [])
        for i, n in enumerate(self.notes):
            self.index.add(i, n)

    def save(self) -> None:
        if self.path:
            with open(self.path, "w", encoding="utf-8") as fh:
                json.dump({"name": self.name, "notes": self.notes}, fh, ensure_ascii=False)

    def add_note(self, text: str) -> str:
        note = second_person(text.strip().rstrip("."))
        note = note[0].upper() + note[1:]
        if note not in self.notes:
            self.notes.append(note)
            self.index = TfidfIndex()
            for i, n in enumerate(self.notes):
                self.index.add(i, n)
        self.save()
        return note

    def search(self, question: str, k: int = 2) -> list[str]:
        hits = self.index.search(second_person(question), k=k)
        return [self.notes[i] for s, c, i in hits if s >= 0.2]

    def forget(self, query: str) -> int:
        if query.strip().lower() in ("all", "everything", "everything about me"):
            n = len(self.notes)
            self.notes, self.name = [], None
        else:
            hits = self.index.search(second_person(query), k=1)
            if not hits or hits[0][0] < 0.2:
                return 0
            self.notes.pop(hits[0][2])
            n = 1
        self.index = TfidfIndex()
        for i, note in enumerate(self.notes):
            self.index.add(i, note)
        self.save()
        return n
