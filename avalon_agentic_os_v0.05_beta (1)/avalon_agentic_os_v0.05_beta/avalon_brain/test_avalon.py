"""Run with:  python test_avalon.py     (no network needed; the web is faked)"""

import json
import tempfile
import unittest

import mathengine as me
from brain import Brain
from language import extract_math, words_to_digits


def fake_fetch(url: str) -> str:
    if "list=search" in url:
        return json.dumps({"query": {"search": [{"title": "Black hole"}]}})
    if "page/summary" in url:
        return json.dumps({
            "extract": "A black hole is a region of spacetime where gravity is so strong that nothing can escape from it. "
                       "The boundary of no escape is called the event horizon.",
            "content_urls": {"desktop": {"page": "https://en.wikipedia.org/wiki/Black_hole"}}})
    raise OSError("no network in tests")


def new_brain(**kw):
    return Brain(data_dir=tempfile.mkdtemp(), fetch=fake_fetch, **kw)


class MathEngine(unittest.TestCase):
    def test_arithmetic_is_exact(self):
        self.assertEqual(me.fmt(me.calc("0.1+0.2")), "3/10 (≈ 0.3)")
        self.assertEqual(me.fmt(me.calc("-2^2")), "-4")
        self.assertEqual(me.fmt(me.calc("2^-1")), "1/2 (≈ 0.5)")
        self.assertEqual(me.fmt(me.calc("5!")), "120")
        self.assertEqual(me.fmt(me.calc("2pi")), "6.283185307")

    def test_errors(self):
        for bad in ("1/0", "2x", "sqrt(-1)", "3 +", "(1+2"):
            with self.assertRaises(me.MathError):
                me.calc(bad)

    def test_solver(self):
        self.assertEqual(me.solve("2x+3=11")[0], "x = 4")
        self.assertEqual(me.solve("x^2-5x+6=0")[0], "x = 2 or x = 3")
        self.assertIn("no real", me.solve("x^2+1=0")[0])
        self.assertIn("no solution", me.solve("2x+1=2x+5")[0])
        self.assertIn("≈ 0.25", me.solve("1/x=4")[0])

    def test_calculus_stats_units(self):
        self.assertEqual(me.derivative_at("x^3", 2), 12.0)
        self.assertEqual(me.integrate("x^2", 0, 3), 9.0)
        self.assertEqual(me.describe("mean", [4, 8, 15, 16, 23, 42]), "18")
        self.assertIn("3.10685596", me.convert(5, "km", "miles"))
        with self.assertRaises(me.MathError):
            me.convert(5, "km", "kg")


class Language(unittest.TestCase):
    def test_number_words(self):
        self.assertEqual(words_to_digits("forty two"), "42")
        self.assertEqual(words_to_digits("one hundred and five"), "105")
        self.assertEqual(words_to_digits("two thousand twenty-six"), "2026")

    def test_extract_math(self):
        self.assertEqual(extract_math("What is 5 plus 3?"), "5 + 3")
        self.assertEqual(extract_math("calculate twelve times eleven"), "12 * 11")
        self.assertIsNone(extract_math("I have 2 dogs"))
        self.assertIsNone(extract_math("hello there"))


class BrainMath(unittest.TestCase):
    def setUp(self):
        self.b = new_brain()

    def ask(self, s):
        return self.b.think(s).text

    def test_natural_language_math(self):
        self.assertEqual(self.ask("what is 12*(3+4)?"), "12*(3+4) = 84")
        self.assertIn("= 65", self.ask("what is twenty three plus forty two"))
        self.assertEqual(self.ask("what is 15% of 80"), "15% of 80 = 12")
        self.assertIn("37.5", self.ask("30 is what percent of 80"))
        self.assertIn("= 110", self.ask("increase 100 by 10%"))
        self.assertIn("x = 4", self.ask("solve 2x + 3 = 11"))
        self.assertIn("3.10685596", self.ask("convert 5 km to miles"))
        self.assertIn("10560", self.ask("how many feet in 2 miles"))
        self.assertIn("5280", self.ask("how many feet are in a mile"))
        self.assertEqual(self.ask("what is 3 squared"), "3^2 = 9")
        self.assertIn("18", self.ask("what is the average of 4, 8, 15, 16, 23, 42"))
        self.assertIn("9", self.ask("integrate x^2 from 0 to 3"))
        self.assertIn("12", self.ask("derivative of x^3 at 2"))

    def test_follow_up_uses_previous_answer(self):
        self.assertIn("42", self.ask("what is 6*7"))
        self.assertEqual(self.ask("add 8"), "50")
        self.assertEqual(self.ask("double it"), "100")
        self.assertEqual(self.ask("now divide that by 4"), "25")

    def test_math_errors_are_explained(self):
        self.assertIn("division by zero", self.ask("what is 5/0"))
        self.assertIn("no value", self.ask("what is 2x + 1").replace("doesn't have a value", "no value").replace("has no value", "no value"))

    def test_multi_part_message(self):
        r = self.b.think("what is 2+2? what is 3*3?")
        self.assertEqual(r.intent, "multi")
        self.assertIn("2+2 = 4", r.text)
        self.assertIn("3*3 = 9", r.text)


class BrainKnowledge(unittest.TestCase):
    def setUp(self):
        self.b = new_brain()

    def ask(self, s):
        return self.b.think(s).text

    def test_logical_inference(self):
        a = self.ask("is a dog an animal?")
        self.assertTrue(a.startswith("Yes"), a)
        self.assertIn("mammal", a)
        self.assertTrue(self.ask("are sparrows animals?").startswith("Yes"))
        self.assertIn("other way", self.ask("is an animal a dog?"))

    def test_definitions_and_facts(self):
        self.assertIn("mammal", self.ask("what is a dog"))
        self.assertIn("Paris", self.ask("what is the capital of France?"))
        self.assertIn("process", self.ask("what is photosynthesis"))

    def test_teaching_then_reasoning(self):
        self.ask("learn that a poodle is a dog")
        self.assertTrue(self.ask("is a poodle an animal?").startswith("Yes"))
        self.assertIn("poodle", self.ask("learn that the zorblax is a poodle"))

    def test_unknown_falls_back_to_research(self):
        r = self.b.think("what is a black hole")
        self.assertIn("event horizon", r.text.lower() + self.b.kb.sentences[-1]["text"].lower())
        self.assertIn("wikipedia", r.text.lower())
        again = self.ask("what is a black hole")  # now it already knows
        self.assertNotIn("Sources", again)

    def test_honest_when_offline(self):
        b = new_brain(allow_network=False)
        self.assertIn("don't know", b.think("what is the airspeed of a swallow").text)


class BrainMemory(unittest.TestCase):
    def test_remembers_user(self):
        b = new_brain()
        b.think("my name is Sam")
        self.assertIn("Sam", b.think("what is my name?").text)
        b.think("remember that my favorite color is green")
        self.assertIn("green", b.think("what is my favorite color?").text)
        self.assertIn("Sam", b.think("what do you remember about me?").text)
        b.think("forget my favorite color")
        self.assertIn("don't", b.think("what is my favorite color?").text)

    def test_persists_between_runs(self):
        d = tempfile.mkdtemp()
        Brain(data_dir=d, fetch=fake_fetch).think("my name is Ada")
        self.assertIn("Ada", Brain(data_dir=d, fetch=fake_fetch).think("who am i").text)


class BrainCode(unittest.TestCase):
    def setUp(self):
        self.b = new_brain()

    def test_writes_verified_code(self):
        r = self.b.think("write a function to check if a number is prime")
        self.assertIn("def is_prime", r.text)
        self.assertTrue(any("matches the expected" in s for s in r.steps))
        r = self.b.think("write a function called my_sort to sort a list")
        self.assertIn("def my_sort", r.text)

    def test_unknown_request_is_honest(self):
        self.assertIn("don't have a template", self.b.think("write a program that plays chess").text)

    def test_runs_and_debugs_user_code(self):
        self.assertIn("2", self.b.think("```python\nprint(1+1)\n```").text)
        self.assertIn("Syntax error", self.b.think("```python\nprint(1+\n```").text)
        crash = self.b.think("```python\nx = 1/0\n```").text
        self.assertIn("ZeroDivisionError", crash)
        self.assertIn("divided by zero", crash)


class BrainSmallTalk(unittest.TestCase):
    def test_basics(self):
        b = new_brain()
        self.assertIn("Avalon", b.think("hello").text)
        self.assertIn("custom", b.think("who are you?").text)
        self.assertEqual(b.think("thanks!").text, "You're welcome!")
        self.assertEqual(b.think("").intent, "none")


if __name__ == "__main__":
    unittest.main(verbosity=1)
