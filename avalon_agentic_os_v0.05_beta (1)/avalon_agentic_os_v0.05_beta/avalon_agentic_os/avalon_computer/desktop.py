"""
Virtual X11 Desktop GUI Controller for Avalon (like Grok Bot / E2B XFCE desktop).
Works inside docker/Dockerfile.computer where Xvfb + Fluxbox + x11vnc + noVNC run on DISPLAY=:99.
Watch Avalon work live at http://localhost:6080/vnc.html when running Docker Compose.
"""
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any


class DesktopController:
    def __init__(self, display: str | None = None, screenshot_dir: str | None = None):
        self.display = display or os.environ.get("DISPLAY", ":99")
        base = screenshot_dir or os.environ.get("AVALON_WORKSPACE", "./avalon_workspace")
        self.screenshot_dir = Path(base).resolve() / ".screenshots"
        self.screenshot_dir.mkdir(parents=True, exist_ok=True)

    def _env(self) -> dict[str, str]:
        env = dict(os.environ)
        env["DISPLAY"] = self.display
        return env

    def _run(self, args: list[str]) -> dict[str, Any]:
        if shutil.which(args[0]) is None:
            return {
                "ok": False,
                "error": f"'{args[0]}' not found. Run Avalon's computer via docker/docker-compose.yml (includes Xvfb, xdotool, scrot, noVNC).",
            }
        try:
            proc = subprocess.run(args, env=self._env(), capture_output=True, text=True, timeout=10)
            return {"ok": proc.returncode == 0, "stdout": proc.stdout.strip(), "stderr": proc.stderr.strip()}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def screenshot(self, filename: str = "desktop_latest.png") -> dict[str, Any]:
        out = self.screenshot_dir / Path(filename).name
        res = self._run(["scrot", "-o", str(out)])
        if res.get("ok"):
            res["screenshot_path"] = str(out)
        return res

    def click(self, x: int, y: int, button: int = 1) -> dict[str, Any]:
        return self._run(["xdotool", "mousemove", str(int(x)), str(int(y)), "click", str(int(button))])

    def double_click(self, x: int, y: int) -> dict[str, Any]:
        return self._run(["xdotool", "mousemove", str(int(x)), str(int(y)), "click", "--repeat", "2", "1"])

    def type_text(self, text: str) -> dict[str, Any]:
        return self._run(["xdotool", "type", "--clearmodifiers", "--delay", "12", str(text)])

    def press_key(self, key: str) -> dict[str, Any]:
        return self._run(["xdotool", "key", str(key)])

    def scroll(self, direction: str = "down", clicks: int = 3) -> dict[str, Any]:
        btn = "5" if direction.lower() == "down" else "4"
        return self._run(["xdotool", "click", "--repeat", str(int(clicks)), btn])

