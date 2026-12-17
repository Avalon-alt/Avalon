"""
Headless Chromium Browser Automation (Playwright) for Avalon.
Gives Avalon real JavaScript-rendered web navigation, clicking, typing, and screenshots.
Install inside the computer container via:
  pip install playwright && playwright install chromium
"""
import os
from pathlib import Path
from typing import Any

from .web_search import validate_public_url


class BrowserController:
    def __init__(self, screenshot_dir: str | None = None):
        base = screenshot_dir or os.environ.get("AVALON_WORKSPACE", "./avalon_workspace")
        self.screenshot_dir = Path(base).resolve() / ".screenshots"
        self.screenshot_dir.mkdir(parents=True, exist_ok=True)
        self._pw = None
        self._browser = None
        self._page = None

    def _ensure_started(self):
        if self._page is not None:
            return
        from playwright.sync_api import sync_playwright

        self._pw = sync_playwright().start()
        self._browser = self._pw.chromium.launch(headless=True, args=["--no-sandbox"])
        self._page = self._browser.new_page(viewport={"width": 1280, "height": 800})

    def open(self, url: str, max_chars: int = 8000) -> dict[str, Any]:
        ok, reason = validate_public_url(url)
        if not ok:
            return {"ok": False, "error": reason}
        try:
            self._ensure_started()
            self._page.goto(url, wait_until="domcontentloaded", timeout=20000)
            text = self._page.inner_text("body")[:max_chars]
            return {"ok": True, "url": self._page.url, "title": self._page.title(), "text": text}
        except Exception as exc:
            return {"ok": False, "error": f"Browser error: {exc}"}

    def click(self, selector: str) -> dict[str, Any]:
        try:
            self._ensure_started()
            self._page.click(selector, timeout=10000)
            return {"ok": True, "url": self._page.url, "clicked": selector}
        except Exception as exc:
            return {"ok": False, "error": f"Browser click error: {exc}"}

    def fill(self, selector: str, text: str) -> dict[str, Any]:
        try:
            self._ensure_started()
            self._page.fill(selector, text, timeout=10000)
            return {"ok": True, "filled": selector}
        except Exception as exc:
            return {"ok": False, "error": f"Browser fill error: {exc}"}

    def screenshot(self, filename: str = "browser_latest.png") -> dict[str, Any]:
        try:
            self._ensure_started()
            safe = Path(filename).name
            out = self.screenshot_dir / safe
            self._page.screenshot(path=str(out), full_page=False)
            return {"ok": True, "screenshot_path": str(out)}
        except Exception as exc:
            return {"ok": False, "error": f"Browser screenshot error: {exc}"}

    def close(self):
        try:
            if self._browser:
                self._browser.close()
            if self._pw:
                self._pw.stop()
        finally:
            self._page = None
            self._browser = None
            self._pw = None

