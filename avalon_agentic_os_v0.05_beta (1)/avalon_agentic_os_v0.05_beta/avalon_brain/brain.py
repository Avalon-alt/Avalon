"""
brain.py - AVALON, the whole brain wired together. 100% custom: no AI provider,
no API keys, nothing but this code (Python standard library only).

    PERCEIVE  -> clean the text, split multi-part messages, spot numbers/intent
    UNDERSTAND-> classify intent (rules + Naive Bayes)
    REASON    -> route to a skill: math engine, logic over knowledge, code engine,
                 memory, research. Every step is recorded in a reasoning trace.
    RESPOND   -> plain-English answer
    LEARN     -> remembers results, taught facts, user facts, researched pages

Use it in your own app:
    from brain import Brain
    avalon = Brain()
    reply = avalon.think("what is 15% of 80?")
    print(reply.text)        # 12
    print(reply.steps)       # how it got there

Or chat in the terminal:   python brain.py
"""

from __future__ import annotations

import os
import re
import sys
from dataclasses import dataclass, field
from fractions import Fraction

import mathengine as me
from coder import Coder, extract_code
from knowledge import KnowledgeBase, UserMemory, article, split_sentences
from language import (IntentClassifier, R_CODE_WRITE, R_FORGET, R_RESEARCH, R_TEACH, R_REMEMBER, math_probe)
from research import Researcher

HERE = os.path.dirname(os.path.abspath(__file__))


@dataclass
class Reply:
    text: str
    intent: str = "none"
    confidence: float = 1.0
    steps: list[str] = field(default_factory=list)

    def __str__(self) -> str:
        return self.text


_LEAD = re.compile(
    r"^(?:please|tell me about|tell me|explain|define|describe|what's|what|who|where|when|why|how|"
    r"is|are|was|were|does|do|did|the|a|an|about)\b\s*", re.I)


def topic_of(question: str) -> str:
    t = question.strip().rstrip("?!. ")
    while True:
        t2 = _LEAD.sub("", t, count=1)
        if t2 == t:
            break
        t = t2
    return t or question


class Brain:
    def __init__(self, data_dir: str | None = None, name: str = "Avalon",
                 allow_network: bool = True, auto_research: bool = True, fetch=None):
        self.name = name
        self.allow_network = allow_network
        self.auto_research = auto_research
        data_dir = data_dir or os.path.join(HERE, "avalon_data")
        os.makedirs(data_dir, exist_ok=True)

        self.kb = KnowledgeBase(os.path.join(data_dir, "knowledge.json"))
        if len(self.kb) == 0:  # first run: load the starter knowledge
            seed = os.path.join(HERE, "seed_knowledge.txt")
            if os.path.exists(seed):
                with open(seed, encoding="utf-8") as fh:
                    self.kb.add_text(fh.read(), source="seed")
                self.kb.save()
        self.memory = UserMemory(os.path.join(data_dir, "memory.json"))
        self.coder = Coder()
        self.researcher = Researcher(fetch)
        self.classifier = IntentClassifier()

        self.last_result = None          # working memory: previous numeric answer ("ans")
        self.last_reply: Reply | None = None

    # ═════════════════════════ main entry point ═══════════════════════════
    def think(self, text: str) -> Reply:
        text = text.strip()
        if not text:
            return Reply("Say something and I'll think about it.", "none", 1.0)
        parts = self._split(text)
        if len(parts) == 1:
            reply = self._think_one(parts[0])
        else:
            replies = [self._think_one(p) for p in parts]
            steps = ["Split your message into %d separate requests." % len(parts)]
            for i, r in enumerate(replies, 1):
                steps += [f"[{i}] {s}" for s in r.steps]
            reply = Reply("\n".join(f"• {r.text}" for r in replies), "multi",
                          min(r.confidence for r in replies), steps)
        self.last_reply = reply
        return reply

    @staticmethod
    def _split(text: str) -> list[str]:
        if "```" in text or R_TEACH.search(text) or R_REMEMBER.search(text) or R_CODE_WRITE.search(text):
            return [text]
        parts = [p.strip() for p in re.split(r"(?<=[?;])\s+|\n+", text) if p.strip()]
        return parts if len(parts) > 1 else [text]

    def _think_one(self, text: str) -> Reply:
        probe = math_probe(text, has_ans=self.last_result is not None)
        intent, conf, why = self.classifier.classify(text, probe)
        steps = [f"Understood as '{intent}' ({conf:.0%} sure) because: {why}"]
        handler = getattr(self, f"_do_{intent}", self._do_knowledge)
        answer = handler(text, probe, steps)
        return Reply(answer, intent, conf, steps)

    # ═════════════════════════ skill: math ════════════════════════════════
    def _remember_result(self, v) -> None:
        if isinstance(v, (Fraction, float)):
            self.last_result = v

    def _do_math(self, text: str, probe: dict, steps: list[str]) -> str:
        kind = probe["kind"]
        env = {"ans": self.last_result} if self.last_result is not None else {}
        try:
            if kind == "anaphora":
                op, n = probe["op"], probe.get("n")
                if op in ("add", "plus", "subtract", "minus", "multiply", "times", "divide") and n is None:
                    return f"{op.capitalize()} by how much? For example: '{op} 5'."
                sym = {"add": "+", "plus": "+", "subtract": "-", "minus": "-", "multiply": "*", "times": "*", "divide": "/"}
                expr = {"halve": "ans/2", "double": "ans*2", "square": "ans^2", "cube": "ans^3"}.get(op) or f"ans {sym[op]} ({n})"
                steps.append(f"'it/that' means my previous answer, {me.fmt(self.last_result)}; computing {expr}")
                v = me.calc(expr, env)
                self._remember_result(v)
                return me.fmt(v)

            if kind == "units":
                steps.append(f"Unit conversion: {probe['a']} → {probe['b']}")
                return me.convert(float(probe["v"]), probe["a"], probe["b"])

            if kind == "pct_of":
                v = Fraction(probe["p"]) / 100 * Fraction(probe["n"])
                steps.append(f"{probe['p']}% of {probe['n']} = {probe['p']}/100 × {probe['n']}")
                self._remember_result(v)
                return f"{probe['p']}% of {probe['n']} = {me.fmt(v)}"
            if kind == "pct_is":
                a, b = Fraction(probe["a"]), Fraction(probe["b"])
                if b == 0:
                    raise me.MathError("can't take a percentage of zero")
                v = a / b * 100
                steps.append(f"{probe['a']} ÷ {probe['b']} × 100")
                self._remember_result(v)
                return f"{probe['a']} is {me.fmt(v)}% of {probe['b']}"
            if kind == "pct_change":
                a, b = Fraction(probe["a"]), Fraction(probe["b"])
                if a == 0:
                    raise me.MathError("can't compute a percentage change from zero")
                v = (b - a) / a * 100
                steps.append(f"(new − old) ÷ old × 100 = ({probe['b']} − {probe['a']}) ÷ {probe['a']} × 100")
                self._remember_result(v)
                return f"Change from {probe['a']} to {probe['b']}: {me.fmt(v)}%"
            if kind == "pct_adj":
                sign = 1 if probe["dir"] in ("increase", "raise") else -1
                n, p = Fraction(probe["n"]), Fraction(probe["p"])
                v = n * (1 + sign * p / 100)
                steps.append(f"{probe['n']} × (1 {'+' if sign > 0 else '−'} {probe['p']}/100)")
                self._remember_result(v)
                return f"{probe['dir'].capitalize()} {probe['n']} by {probe['p']}% = {me.fmt(v)}"
        except me.MathError as e:
            return f"I couldn't compute that: {e}."

        return self._do_math_rest(text, probe, steps, env)

    def _do_math_rest(self, text: str, probe: dict, steps: list[str], env: dict) -> str:
        kind = probe["kind"]
        try:
            if kind == "derivative":
                var = self._single_var(probe["f"])
                v = me.derivative_at(probe["f"], float(probe["x"]), var)
                steps.append(f"Numerical derivative (central difference) of {probe['f']} at {var} = {probe['x']}")
                self._remember_result(v)
                return f"d/d{var} of {probe['f']} at {var} = {probe['x']} is ≈ {me.fmt(v)}"
            if kind == "integral":
                var = self._single_var(probe["f"])
                v = me.integrate(probe["f"], float(probe["a"]), float(probe["b"]), var)
                steps.append("Numerical integration (Simpson's rule, 2000 slices)")
                self._remember_result(v)
                return f"The integral of {probe['f']} from {probe['a']} to {probe['b']} is ≈ {me.fmt(v)}"
            if kind == "stats":
                steps.append(f"Found the numbers {[me.fmt(n) for n in probe['nums']]}")
                return f"The {probe['fn']} of those numbers is {me.describe(probe['fn'], probe['nums'])}"
            if kind == "equation":
                ans, st = me.solve(probe["expr"], env)
                steps += st
                return ans
            left, _ = me.parse(probe["expr"])
            missing = sorted(me.free_vars(left, env))
            if missing:
                return (f"I can't produce a number because {', '.join(missing)} has no value. "
                        f"Give me an equation (e.g. '{probe['expr']} = 10') and I'll solve for it.")
            steps.append(f"Read the expression as: {probe['expr']}")
            v = me.evaluate(left, env)
            steps.append("Evaluated with exact fraction arithmetic")
            self._remember_result(v)
            return f"{probe['expr']} = {me.fmt(v)}"
        except me.MathError as e:
            return f"I couldn't compute that: {e}."

    @staticmethod
    def _single_var(expr: str) -> str:
        left, _ = me.parse(expr)
        names = sorted(me.free_vars(left))
        return names[0] if names else "x"

    # ═════════════════════════ skill: code ════════════════════════════════
    def _do_code_run(self, text: str, probe, steps: list[str]) -> str:
        code, lang = extract_code(text)
        if code is None:
            return "Put the code in a ```python ... ``` block and I'll check it and run it."
        if lang not in ("python", "py", "python3"):
            return f"I can only run Python right now (you gave me {lang})."
        ans, st = self.coder.run(code)
        steps += st
        return ans

    def _do_code_write(self, text: str, probe, steps: list[str]) -> str:
        built = self.coder.build(text)
        if built is None:
            known = ", ".join(t.id for t in self.coder.templates)
            return ("I don't have a template for that yet. I can write: " + known + ".\n"
                    "Or paste your own code in a ```python block``` and I'll check, run and debug it. "
                    "(Writing arbitrary new programs needs a trained language model; see the README.)")
        ans, st = built
        steps += st
        return ans

    # ═════════════════════════ skill: knowledge & research ════════════════
    def _do_knowledge(self, text: str, probe, steps: list[str]) -> str:
        ans = self.kb.ask(text)
        if ans:
            steps += ans.steps
            return ans.text
        steps.append("Searched my knowledge: nothing relevant enough")
        if self.allow_network and self.auto_research:
            result = self._research(topic_of(text), steps, question=text)
            if result:
                return result
        return ("I don't know that yet. Teach me with 'learn that <fact>', "
                "or ask me to 'research <topic>'.")

    def _do_research(self, text: str, probe, steps: list[str]) -> str:
        topic = re.sub(r"^(?:about|for|on)\s+", "", R_RESEARCH.sub("", text, count=1).strip(" ?.!"), flags=re.I)
        if not topic:
            return "What should I research?"
        if not self.allow_network:
            return "Research needs internet access, and it's turned off (allow_network=False)."
        return self._research(topic, steps, question=topic) or f"I couldn't find anything reliable about '{topic}'."

    def _research(self, topic: str, steps: list[str], question: str) -> str | None:
        try:
            results = self.researcher.wikipedia(topic, limit=2)
        except Exception as e:
            steps.append(f"Web lookup failed ({type(e).__name__})")
            return f"I couldn't reach the web just now ({type(e).__name__}), so I can't research '{topic}'."
        if not results:
            steps.append("Web lookup returned nothing")
            return None
        learned = 0
        for title, extract, url in results:
            learned += self.kb.add_text(extract, source=url)
        self.kb.save()
        steps.append(f"Read {len(results)} page(s) and stored {learned} new fact(s) in my knowledge")
        focused = self.kb.ask(question)
        if focused:
            steps += focused.steps
            body = focused.text
        else:
            body = " ".join(split_sentences(results[0][1])[:3])
        return f"{body}\n\n(Sources: {', '.join(u for _, _, u in results)}; saved to my knowledge.)"

    def _do_teach(self, text: str, probe, steps: list[str]) -> str:
        body = R_TEACH.sub("", text, count=1).strip()
        before = len(self.kb.triples)
        added = self.kb.add_text(body, source="taught by user")
        self.kb.save()
        new_t = self.kb.triples[before:]
        steps.append(f"Split into {len(split_sentences(body))} sentence(s); {added} new; {len(new_t)} turned into logic facts")
        msg = f"Learned {added} new fact(s)." if added else "I already knew that."
        if new_t:
            msg += " I understood: " + "; ".join(f"{t['sd']} —{t['r'].replace('_', ' ')}→ {t['od']}" for t in new_t[:4])
        return msg

    # ═════════════════════════ skill: memory ══════════════════════════════
    def _do_remember(self, text: str, probe, steps: list[str]) -> str:
        m = re.match(r"^\s*my name is\s+([A-Za-z][\w'-]*(?:\s+[A-Z][\w'-]*)?)", text, re.I)
        if m:
            self.memory.name = m.group(1).strip()
            self.memory.save()
            steps.append("Stored your name")
            return f"Nice to meet you, {self.memory.name}. I'll remember your name."
        body = re.sub(r"^\s*(?:please\s+)?(?:remember|memorize|note)\b(?:\s+that)?\s*", "", text, flags=re.I).strip()
        note = self.memory.add_note(body or text)
        steps.append("Saved to personal memory, rewritten from your point of view")
        return f"Got it. I'll remember: {note}."

    def _do_recall(self, text: str, probe, steps: list[str]) -> str:
        low = text.lower()
        if re.search(r"\bmy name\b|\bwho am i\b", low):
            return f"Your name is {self.memory.name}." if self.memory.name else "I don't know your name yet. Tell me: 'my name is ...'."
        if re.search(r"remember about me|know about me", low):
            items = ([f"Your name is {self.memory.name}."] if self.memory.name else []) + [n + "." for n in self.memory.notes]
            return "\n".join(f"• {i}" for i in items) if items else "I don't have anything stored about you yet."
        found = self.memory.search(text)
        steps.append(f"Searched personal memory: {len(found)} match(es)")
        return (found[0] + ".") if found else "I don't have anything stored about that."

    def _do_forget(self, text: str, probe, steps: list[str]) -> str:
        q = re.sub(r"^(?:about|that)\s+", "", R_FORGET.sub("", text, count=1).strip(), flags=re.I)
        n = self.memory.forget(q)
        steps.append(f"Removed {n} item(s) from personal memory")
        return f"Forgotten ({n} item{'s' if n != 1 else ''})." if n else "I couldn't find anything matching that to forget."

    # ═════════════════════════ skill: small talk ══════════════════════════
    def _do_smalltalk(self, text: str, probe, steps: list[str]) -> str:
        low = text.lower()
        who = f", {self.memory.name}" if self.memory.name else ""
        if re.search(r"thank", low):
            return "You're welcome!"
        if re.search(r"\b(bye|goodbye|see you)\b", low):
            return f"Goodbye{who}!"
        if re.search(r"how are you|how do you feel", low):
            return "I'm a program, so I don't have feelings, but everything is running well. What shall we work on?"
        if re.search(r"who are you|your name|about yourself|are you (?:a|an|alive)", low):
            return (f"I'm {self.name}, a custom-built reasoning engine. I have my own math engine, a knowledge base I can "
                    "reason over, a code engine, and a memory. No outside AI model is involved.")
        if re.match(r"\s*(?:hi|hello|hey|yo|howdy|good)", low):
            return f"Hello{who}! I'm {self.name}. Ask me math, logic, or code questions, teach me facts, or ask me to research something."
        return self.capabilities()

    def capabilities(self) -> str:
        return (f"I'm {self.name}. Things I can do:\n"
                "• Math: arithmetic, equations ('solve x^2-5x+6=0'), percentages, units, stats, derivatives, integrals\n"
                "• Logic: 'is a dog an animal?' (I chain facts I know)\n"
                "• Knowledge: 'learn that ...' teaches me; 'research <topic>' reads Wikipedia\n"
                "• Code: 'write a function to check primes' (tested before I show it); paste ```python code``` to run/debug it\n"
                "• Memory: 'my name is ...', 'remember that ...', 'what do you remember about me?'")

    # ═════════════════════════ housekeeping ═══════════════════════════════
    def learn_file(self, path: str) -> int:
        """Feed Avalon a text file; every sentence becomes searchable knowledge."""
        with open(path, encoding="utf-8", errors="replace") as fh:
            added = self.kb.add_text(fh.read(), source=os.path.basename(path))
        self.kb.save()
        return added


# ═════════════════════════ command-line chat ══════════════════════════════
HELP = ("Commands: /why (show my reasoning)  /learn <file.txt>  /notes  /facts  /help  /quit\n"
        "Try: 'what is 15% of 80'  |  'solve x^2-5x+6=0'  |  'is a dog an animal?'  |  'write a function to check primes'")


def main() -> None:
    brain = Brain()
    print(f"{brain.name} is online. {len(brain.kb)} facts known. (100% custom, no AI provider)\n{HELP}\n")
    while True:
        try:
            text = input("you> ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if not text:
            continue
        if text in ("/quit", "/exit"):
            break
        if text == "/help":
            print(brain.capabilities() + "\n\n" + HELP + "\n"); continue
        if text == "/why":
            r = brain.last_reply
            print("\n".join(f"  · {s}" for s in r.steps) + "\n" if r else "Nothing yet.\n"); continue
        if text == "/notes":
            print((f"Name: {brain.memory.name}\n" if brain.memory.name else "") + "\n".join(f"• {n}" for n in brain.memory.notes) + "\n"); continue
        if text == "/facts":
            print(f"{len(brain.kb)} sentences, {len(brain.kb.triples)} logic facts known.\n"); continue
        if text.startswith("/learn "):
            path = text[7:].strip().strip("'\"")
            try:
                print(f"Learned {brain.learn_file(path)} new sentences from {path}.\n")
            except OSError as e:
                print(f"Couldn't read that file: {e}\n")
            continue
        print(f"\n{brain.name}> {brain.think(text).text}\n")


if __name__ == "__main__":
    main()
