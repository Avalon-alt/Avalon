"""Avalon v0.05 beta facade: deterministic skills plus explicit web/computer tools.

This joins existing components without pretending that a blank Frontier checkpoint
is a capable general-purpose language model. Natural-language computer actions are
not guessed or auto-executed; use the explicit tool() method for those.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OS_ROOT = ROOT / "avalon_agentic_os"
for path in (str(HERE), str(ROOT), str(OS_ROOT)):
    if path not in sys.path:
        sys.path.insert(0, path)

from brain import Brain
from avalon_computer.agent import LocalToolExecutor


class Avalon05:
    """Practical interface to Avalon’s deterministic brain and own computer.

    `think()` routes math/code/knowledge to the deterministic brain, and explicit
    web-search/read-URL requests to the public-web tools. `tool()` exposes the
    workspace/browser/desktop tools with their approval policy intact.
    """

    def __init__(self, data_dir: str | None = None, workspace_dir: str | None = None,
                 allow_network: bool = True, auto_research: bool = True,
                 searxng_url: str | None = None, remote_computer_url: str | None = None,
                 remote_token: str | None = None):
        self.brain = Brain(data_dir=data_dir, allow_network=allow_network,
                           auto_research=auto_research)
        self.tools = LocalToolExecutor(remote_computer_url=remote_computer_url,
                                       remote_token=remote_token,
                                       workspace_dir=workspace_dir,
                                       searxng_url=searxng_url)
    def think(self, text: str) -> str:
        """Answer with Avalon's deterministic skills; never call an LLM provider."""
        q = text.strip()
        m = re.match(r"^(?:please\s+)?(?:search(?: the web)? for|look up|web search)\s+(.+?)\s*[?.!]*$", q, re.I)
        if m:
            if not self.brain.allow_network:
                return "Internet access is disabled (allow_network=False)."
            result = self.tools.execute("web_search", {"query": m.group(1), "max_results": 5})
            return self._format_search(result)
        m = re.match(r"^(?:please\s+)?(?:read|open|fetch)\s+(https?://\S+)\s*[?.!]*$", q, re.I)
        if m:
            if not self.brain.allow_network:
                return "Internet access is disabled (allow_network=False)."
            result = self.tools.execute("read_url", {"url": m.group(1), "max_chars": 8000})
            if not result.get("ok"):
                return f"Could not read URL: {result.get('error', 'unknown error')}"
            title = result.get("title") or result.get("url", m.group(1))
            return f"{title}\n{result.get('text', '')}\n\nSource: {result.get('url', m.group(1))}"
        reply = self.brain.think(q)
        return reply.text

    def tool(self, name: str, **args: Any) -> dict[str, Any]:
        """Call an explicit computer/web tool, preserving approval gates."""
        if not self.brain.allow_network and name in {"web_search", "read_url", "browser_open"}:
            return {"ok": False, "error": "Internet access is disabled (allow_network=False)."}
        return self.tools.execute(name, args)

    @staticmethod
    def _format_search(result: dict[str, Any]) -> str:
        if not result.get("ok"):
            error = result.get("error")
            if error:
                return f"Web search failed: {error}"
        rows = result.get("results", [])
        if not rows:
            errors = result.get("errors", [])
            if errors:
                return "Web search could not reach a search source: " + "; ".join(map(str, errors))
            return "No web results found."
        lines = [f"Web search results ({result.get('source', 'web')}):"]
        for i, row in enumerate(rows, 1):
            title = row.get("title") or "Untitled"
            url = row.get("url") or ""
            snippet = row.get("snippet") or row.get("content") or ""
            lines.append(f"{i}. {title}\n   {url}\n   {snippet}")
        return "\n".join(lines)
