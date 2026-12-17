"""Offline tests for the v0.05 combined brain/computer facade."""
import tempfile
import unittest
from unittest.mock import patch

from ava05 import Avalon05


class Avalon05Tests(unittest.TestCase):
    def make_avalon(self, **kwargs):
        kwargs.setdefault("data_dir", tempfile.mkdtemp())
        kwargs.setdefault("workspace_dir", tempfile.mkdtemp())
        kwargs.setdefault("allow_network", False)
        return Avalon05(**kwargs)

    def test_math_routes_to_deterministic_brain(self):
        ava = self.make_avalon()
        with patch.object(ava, "_generate_local") as generate:
            self.assertEqual(ava.think("what is 6 times 7"), "6 * 7 = 42")
        generate.assert_not_called()

    def test_memory_commands_stay_on_custom_brain(self):
        ava = self.make_avalon()
        with patch.object(ava, "_generate_local") as generate:
            ava.think("my name is Nikki")
            answer = ava.think("what is my name")
        self.assertIn("Nikki", answer)
        generate.assert_not_called()

    def test_ordinary_language_routes_to_local_derived_checkpoint(self):
        ava = self.make_avalon()
        with patch.object(ava, "_generate_local", return_value="A local answer.") as generate:
            result = ava.think("Explain why leaves change color in autumn.")
        self.assertEqual(result, "A local answer.")
        generate.assert_called_once_with("Explain why leaves change color in autumn.")

    def test_unsupported_code_generation_routes_to_local_checkpoint(self):
        ava = self.make_avalon()
        with patch.object(ava, "_generate_local", return_value="def sort_items(items): ...") as generate:
            result = ava.think("Write a Python function to sort a list by length.")
        self.assertIn("def sort_items", result)
        generate.assert_called_once()

    def test_local_model_can_be_disabled(self):
        ava = self.make_avalon(local_model_enabled=False)
        with patch.object(ava, "_generate_local") as generate:
            result = ava.think("Explain why leaves change color in autumn.")
        generate.assert_not_called()
        self.assertTrue(result)

    def test_missing_local_checkpoint_is_reported_clearly(self):
        ava = self.make_avalon(local_model_path=tempfile.mkdtemp())
        result = ava.think("Explain the difference between precipitation and evaporation.")
        self.assertIn("Local Avalon model unavailable", result)
        self.assertIn("manifest not found", result)

    def test_web_search_is_explicit_and_formats_citation(self):
        ava = self.make_avalon(allow_network=True)
        with patch.object(ava.tools, "execute", return_value={
            "ok": True, "source": "test", "results": [{
                "title": "Example", "url": "https://example.org/", "snippet": "A result"
            }]
        }) as execute:
            result = ava.think("search the web for example")
        execute.assert_called_once_with("web_search", {"query": "example", "max_results": 5})
        self.assertIn("https://example.org/", result)
        self.assertIn("A result", result)

    def test_network_off_by_default_disallows_explicit_lookup(self):
        ava = self.make_avalon()
        with patch.object(ava.tools, "execute") as execute:
            result = ava.think("search the web for example")
        execute.assert_not_called()
        self.assertIn("disabled", result)

    def test_offline_search_errors_are_not_hidden(self):
        result = Avalon05._format_search({
            "query": "test", "source": "none", "results": [],
            "errors": ["ddg: network unreachable", "wikipedia: timeout"]
        })
        self.assertIn("network unreachable", result)
        self.assertIn("timeout", result)

    def test_offline_browser_tool_is_blocked(self):
        ava = self.make_avalon()
        with patch.object(ava.tools, "execute") as execute:
            result = ava.tool("browser_open", url="https://example.org")
        execute.assert_not_called()
        self.assertFalse(result["ok"])
        self.assertIn("disabled", result["error"])

    def test_computer_tool_requires_explicit_method_call(self):
        ava = self.make_avalon()
        with patch.object(ava.tools, "execute", return_value={"ok": True, "path": "note.txt"}) as execute:
            result = ava.tool("write_file", path="note.txt", content="hello")
        execute.assert_called_once_with("write_file", {"path": "note.txt", "content": "hello"})
        self.assertTrue(result["ok"])

    def test_reference_provider_methods_and_switch_are_not_exposed(self):
        ava = self.make_avalon()
        self.assertFalse(hasattr(ava, "ask_reference"))
        self.assertFalse(hasattr(ava, "compare"))
        with self.assertRaises(TypeError):
            ava.think("write a Python program", use_reference=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
