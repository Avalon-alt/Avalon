"""Layered human-in-the-loop approval policy for Avalon's computer actions."""
import re
from dataclasses import dataclass


RISKY_SHELL_PATTERNS = [
    re.compile(r"\brm\s+-[^\s]*r[^\s]*f\b", re.IGNORECASE),
    re.compile(r"\bsudo\b", re.IGNORECASE),
    re.compile(r"\bmkfs\b", re.IGNORECASE),
    re.compile(r"\bdd\s+if=", re.IGNORECASE),
    re.compile(r"\bshutdown\b|\breboot\b|\bhalt\b", re.IGNORECASE),
    re.compile(r"\bchmod\s+-R\s+777\b", re.IGNORECASE),
    re.compile(r"(curl|wget)\s+.*\|\s*(sh|bash|python)", re.IGNORECASE),
    re.compile(r"\bgit\s+push\s+.*--force\b", re.IGNORECASE),
]

ALWAYS_ASK_TOOLS = {"ask_human_approval"}


@dataclass
class ApprovalDecision:
    allowed: bool
    needs_approval: bool
    reason: str = ""


class ApprovalPolicy:
    """
    Mirrors production agent approval gates (similar to Grok Bot's Auto Review rules):
      - Safe workspace reads/writes/searches auto-run.
      - Destructive shell commands or explicit human hand-offs pause for approval.
    """

    def __init__(self, strict: bool = True, auto_approve_bash: bool = False):
        self.strict = strict
        self.auto_approve_bash = auto_approve_bash

    def evaluate(self, tool_name: str, args: dict) -> ApprovalDecision:
        if tool_name in ALWAYS_ASK_TOOLS:
            return ApprovalDecision(
                allowed=False,
                needs_approval=True,
                reason=str(args.get("reason", "Agent requested human confirmation (e.g. login/CAPTCHA/sensitive action).")),
            )

        if tool_name == "bash" and not self.auto_approve_bash:
            cmd = str(args.get("command", ""))
            for pat in RISKY_SHELL_PATTERNS:
                if pat.search(cmd):
                    return ApprovalDecision(
                        allowed=False,
                        needs_approval=True,
                        reason=f"Blocked risky shell command matching policy rule '{pat.pattern}'.",
                    )

        if self.strict and tool_name in {"desktop_click", "desktop_type"}:
            # Optional sensitive hint from caller
            if args.get("sensitive"):
                return ApprovalDecision(
                    allowed=False,
                    needs_approval=True,
                    reason="Sensitive desktop interaction requires approval.",
                )

        return ApprovalDecision(allowed=True, needs_approval=False)

