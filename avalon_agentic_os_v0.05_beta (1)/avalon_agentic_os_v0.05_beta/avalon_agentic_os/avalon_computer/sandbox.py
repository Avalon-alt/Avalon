"""
Persistent Virtual Computer Workspace & Shell Sandbox for Avalon.
For production multi-user deployments, run this INSIDE a Docker container
(see docker/Dockerfile.computer) or a Firecracker microVM (e.g. self-hosted E2B).
"""
import os
import subprocess
from pathlib import Path
from typing import Any


SAFE_ENV_KEYS = ("PATH", "LANG", "LC_ALL", "TERM", "DISPLAY", "PYTHONPATH")


class ComputerSandbox:
    def __init__(
        self,
        workspace_dir: str | None = None,
        max_output_chars: int = 8000,
        default_timeout: int = 20,
    ):
        base = workspace_dir or os.environ.get("AVALON_WORKSPACE", "./avalon_workspace")
        self.workspace = Path(base).resolve()
        self.workspace.mkdir(parents=True, exist_ok=True)
        self.max_output_chars = max_output_chars
        self.default_timeout = default_timeout

    def _resolve_safe_path(self, rel_path: str) -> Path:
        candidate = (self.workspace / rel_path).resolve()
        if candidate != self.workspace and self.workspace not in candidate.parents:
            raise PermissionError(f"Path traversal blocked: '{rel_path}' escapes workspace")
        return candidate

    def write_file(self, path: str, content: str) -> dict[str, Any]:
        try:
            target = self._resolve_safe_path(path)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")
            return {"ok": True, "path": str(target.relative_to(self.workspace)), "bytes": len(content.encode("utf-8"))}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def read_file(self, path: str, max_chars: int | None = None) -> dict[str, Any]:
        limit = max_chars or self.max_output_chars
        try:
            target = self._resolve_safe_path(path)
            if not target.is_file():
                return {"ok": False, "error": f"File not found: {path}"}
            text = target.read_text(encoding="utf-8", errors="replace")
            truncated = len(text) > limit
            return {
                "ok": True,
                "path": str(target.relative_to(self.workspace)),
                "content": text[:limit],
                "truncated": truncated,
            }
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def list_files(self, path: str = ".") -> dict[str, Any]:
        try:
            target = self._resolve_safe_path(path)
            if not target.is_dir():
                return {"ok": False, "error": f"Directory not found: {path}"}
            entries = []
            for p in sorted(target.iterdir()):
                entries.append({
                    "name": p.name,
                    "type": "dir" if p.is_dir() else "file",
                    "size": p.stat().st_size if p.is_file() else 0,
                })
            return {"ok": True, "path": path, "entries": entries[:200]}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def bash(self, command: str, timeout: int | None = None) -> dict[str, Any]:
        clean_env = {k: os.environ[k] for k in SAFE_ENV_KEYS if k in os.environ}
        clean_env["HOME"] = str(self.workspace)
        try:
            proc = subprocess.run(
                command,
                shell=True,
                cwd=str(self.workspace),
                env=clean_env,
                capture_output=True,
                text=True,
                timeout=timeout or self.default_timeout,
            )
            return {
                "ok": proc.returncode == 0,
                "exit_code": proc.returncode,
                "stdout": proc.stdout[: self.max_output_chars],
                "stderr": proc.stderr[: self.max_output_chars],
            }
        except subprocess.TimeoutExpired:
            return {"ok": False, "exit_code": -1, "stdout": "", "stderr": "Command timed out"}
        except Exception as exc:
            return {"ok": False, "exit_code": -1, "stdout": "", "stderr": str(exc)}

