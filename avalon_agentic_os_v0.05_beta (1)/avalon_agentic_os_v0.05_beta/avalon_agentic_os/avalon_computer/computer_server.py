"""
Control daemon that runs INSIDE Avalon's isolated virtual computer container.
The neural brain sends authenticated JSON tool calls here so model-generated
shell commands and browser actions never execute on the GPU host OS.
"""
import os
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel

from .approvals import ApprovalPolicy
from .browser import BrowserController
from .desktop import DesktopController
from .sandbox import ComputerSandbox
from .web_search import WebSearchClient

COMPUTER_TOKEN = os.environ.get("AVALON_COMPUTER_TOKEN", "")

app = FastAPI(title="Avalon Virtual Computer Daemon", version="0.2.0")
sandbox = ComputerSandbox()
web = WebSearchClient()
browser = BrowserController()
desktop = DesktopController()
policy = ApprovalPolicy()


def _auth(authorization: str | None = Header(default=None)):
    if COMPUTER_TOKEN and authorization != f"Bearer {COMPUTER_TOKEN}":
        raise HTTPException(status_code=401, detail="Unauthorized")


class ToolCallRequest(BaseModel):
    tool: str
    args: dict[str, Any] = {}


def dispatch_tool(tool: str, args: dict[str, Any]) -> dict[str, Any]:
    decision = policy.evaluate(tool, args)
    if decision.needs_approval:
        return {"ok": False, "needs_approval": True, "reason": decision.reason, "tool": tool, "args": args}

    if tool == "web_search":
        return web.search(str(args.get("query", "")), max_results=int(args.get("max_results", 5)))
    if tool == "read_url":
        return web.read_url(str(args.get("url", "")), max_chars=int(args.get("max_chars", 8000)))
    if tool == "bash":
        return sandbox.bash(str(args.get("command", "")), timeout=int(args.get("timeout", 20)))
    if tool == "write_file":
        return sandbox.write_file(str(args.get("path", "")), str(args.get("content", "")))
    if tool == "read_file":
        return sandbox.read_file(str(args.get("path", "")))
    if tool == "list_files":
        return sandbox.list_files(str(args.get("path", ".")))
    if tool == "browser_open":
        return browser.open(str(args.get("url", "")))
    if tool == "browser_click":
        return browser.click(str(args.get("selector", "")))
    if tool == "browser_fill":
        return browser.fill(str(args.get("selector", "")), str(args.get("text", "")))
    if tool == "browser_screenshot":
        return browser.screenshot(str(args.get("filename", "browser_latest.png")))
    if tool == "desktop_screenshot":
        return desktop.screenshot(str(args.get("filename", "desktop_latest.png")))
    if tool == "desktop_click":
        return desktop.click(int(args["x"]), int(args["y"]), int(args.get("button", 1)))
    if tool == "desktop_type":
        return desktop.type_text(str(args.get("text", "")))
    if tool == "desktop_key":
        return desktop.press_key(str(args.get("key", "Return")))
    if tool == "desktop_scroll":
        return desktop.scroll(str(args.get("direction", "down")), int(args.get("clicks", 3)))
    return {"ok": False, "error": f"Unknown tool '{tool}'"}


@app.get("/v1/health")
def health():
    return {"status": "ok", "workspace": str(sandbox.workspace), "searxng_url": web.searxng_url or "fallback"}


@app.post("/v1/tool", dependencies=[Depends(_auth)])
def execute(req: ToolCallRequest):
    return dispatch_tool(req.tool, req.args)

