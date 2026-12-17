"""
Autonomous ReAct / Tool-Use Agent Loop connecting Avalon's neural brain
(avalon_frontier) to its own Web Search + Virtual Computer.

Protocol learned during SFT / RLVR:
  <|think|>step-by-step reasoning<|/think|>
  <|tool_call|>{"tool": "web_search", "args": {"query": "..."}}<|/tool_call|>
  <|tool_result|>{"results": [...]}<|/tool_result|>
  ...
  Final natural-language answer<|eos|>
"""
import json
import os
import re
import urllib.request
from typing import Any, Callable

from .approvals import ApprovalPolicy
from .browser import BrowserController
from .desktop import DesktopController
from .sandbox import ComputerSandbox
from .web_search import WebSearchClient


TOOL_CALL_RE = re.compile(r"<\|tool_call\|>\s*(\{.*?\})\s*<\|/tool_call\|>", re.DOTALL)

TOOL_SCHEMAS = [
    {"name": "web_search", "args": {"query": "str", "max_results": "int (optional)"}},
    {"name": "read_url", "args": {"url": "str", "max_chars": "int (optional)"}},
    {"name": "bash", "args": {"command": "str", "timeout": "int (optional)"}},
    {"name": "write_file", "args": {"path": "str", "content": "str"}},
    {"name": "read_file", "args": {"path": "str"}},
    {"name": "list_files", "args": {"path": "str (optional)"}},
    {"name": "browser_open", "args": {"url": "str"}},
    {"name": "browser_click", "args": {"selector": "str"}},
    {"name": "browser_fill", "args": {"selector": "str", "text": "str"}},
    {"name": "browser_screenshot", "args": {"filename": "str (optional)"}},
    {"name": "desktop_screenshot", "args": {"filename": "str (optional)"}},
    {"name": "desktop_click", "args": {"x": "int", "y": "int", "button": "int (optional)"}},
    {"name": "desktop_type", "args": {"text": "str"}},
    {"name": "desktop_key", "args": {"key": "str (e.g. Return, ctrl+l)"}},
    {"name": "desktop_scroll", "args": {"direction": "up|down", "clicks": "int (optional)"}},
    {"name": "ask_human_approval", "args": {"reason": "str"}},
]


class LocalToolExecutor:
    """Runs tools directly inside workspace (dev/beta) OR forwards to isolated container daemon."""

    def __init__(
        self,
        remote_computer_url: str | None = None,
        remote_token: str | None = None,
        workspace_dir: str | None = None,
        searxng_url: str | None = None,
        approval_policy: ApprovalPolicy | None = None,
    ):
        self.remote_url = (remote_computer_url if remote_computer_url is not None else os.environ.get("AVALON_COMPUTER_URL", "")).rstrip("/")
        self.remote_token = remote_token if remote_token is not None else os.environ.get("AVALON_COMPUTER_TOKEN", "")
        self.policy = approval_policy or ApprovalPolicy()
        self.sandbox = ComputerSandbox(workspace_dir=workspace_dir)
        self.web = WebSearchClient(searxng_url=searxng_url)
        self.browser = BrowserController(screenshot_dir=workspace_dir)
        self.desktop = DesktopController(screenshot_dir=workspace_dir)

    def execute(self, tool: str, args: dict[str, Any]) -> dict[str, Any]:
        decision = self.policy.evaluate(tool, args)
        if decision.needs_approval:
            return {"ok": False, "needs_approval": True, "reason": decision.reason, "tool": tool, "args": args}

        if self.remote_url:
            headers = {"Content-Type": "application/json"}
            if self.remote_token:
                headers["Authorization"] = f"Bearer {self.remote_token}"
            body = json.dumps({"tool": tool, "args": args}).encode("utf-8")
            req = urllib.request.Request(f"{self.remote_url}/v1/tool", data=body, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=30) as resp:
                return json.loads(resp.read().decode("utf-8"))

        if tool == "web_search":
            return self.web.search(str(args.get("query", "")), max_results=int(args.get("max_results", 5)))
        if tool == "read_url":
            return self.web.read_url(str(args.get("url", "")), max_chars=int(args.get("max_chars", 8000)))
        if tool == "bash":
            return self.sandbox.bash(str(args.get("command", "")), timeout=int(args.get("timeout", 20)))
        if tool == "write_file":
            return self.sandbox.write_file(str(args.get("path", "")), str(args.get("content", "")))
        if tool == "read_file":
            return self.sandbox.read_file(str(args.get("path", "")))
        if tool == "list_files":
            return self.sandbox.list_files(str(args.get("path", ".")))
        if tool == "browser_open":
            return self.browser.open(str(args.get("url", "")))
        if tool == "browser_click":
            return self.browser.click(str(args.get("selector", "")))
        if tool == "browser_fill":
            return self.browser.fill(str(args.get("selector", "")), str(args.get("text", "")))
        if tool == "browser_screenshot":
            return self.browser.screenshot(str(args.get("filename", "browser_latest.png")))
        if tool == "desktop_screenshot":
            return self.desktop.screenshot(str(args.get("filename", "desktop_latest.png")))
        if tool == "desktop_click":
            return self.desktop.click(int(args["x"]), int(args["y"]), int(args.get("button", 1)))
        if tool == "desktop_type":
            return self.desktop.type_text(str(args.get("text", "")))
        if tool == "desktop_key":
            return self.desktop.press_key(str(args.get("key", "Return")))
        if tool == "desktop_scroll":
            return self.desktop.scroll(str(args.get("direction", "down")), int(args.get("clicks", 3)))
        return {"ok": False, "error": f"Unknown tool '{tool}'"}


def parse_tool_call(text: str) -> dict[str, Any] | None:
    m = TOOL_CALL_RE.search(text)
    if not m:
        return None
    try:
        obj = json.loads(m.group(1))
        if isinstance(obj, dict) and "tool" in obj:
            obj.setdefault("args", {})
            return obj
    except json.JSONDecodeError:
        return None
    return None


class AvalonAgent:
    """
    Connects any Avalon text generation function (model_fn(transcript) -> str)
    to Avalon's persistent virtual computer & live web search loop.
    """

    def __init__(self, model_fn: Callable[[str], str], executor: LocalToolExecutor | None = None, max_steps: int = 8):
        self.model_fn = model_fn
        self.executor = executor or LocalToolExecutor()
        self.max_steps = max_steps

    def run(self, user_goal: str) -> dict[str, Any]:
        transcript = f"<|bos|><|user|>{user_goal.strip()}<|assistant|>"
        trace: list[dict[str, Any]] = []

        for step in range(1, self.max_steps + 1):
            model_out = self.model_fn(transcript)
            call = parse_tool_call(model_out)

            if call is None:
                clean = model_out.replace("<|eos|>", "").strip()
                return {"status": "completed", "final_answer": clean, "steps": step, "trace": trace}

            tool_name = str(call["tool"])
            tool_args = call.get("args", {}) if isinstance(call.get("args"), dict) else {}
            result = self.executor.execute(tool_name, tool_args)
            trace.append({"step": step, "thought_and_call": model_out, "tool": tool_name, "args": tool_args, "result": result})

            if result.get("needs_approval"):
                return {
                    "status": "paused_for_approval",
                    "reason": result.get("reason", "Human approval required"),
                    "pending_tool": tool_name,
                    "pending_args": tool_args,
                    "steps": step,
                    "trace": trace,
                }

            result_json = json.dumps(result, ensure_ascii=False)[:4000]
            transcript += f"{model_out}<|tool_result|>{result_json}<|/tool_result|>"

        return {
            "status": "max_steps_reached",
            "final_answer": "Stopped after reaching max agent steps.",
            "steps": self.max_steps,
            "trace": trace,
        }

