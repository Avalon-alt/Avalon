"""Training-only local Qwen teacher client.

This utility is for offline distillation-data generation/evaluation only. The Avalon05
runtime must not import or call it to answer user requests. It does not load Qwen
weights into Avalon; the endpoint defaults to local loopback Ollama.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request


class ReferenceModelError(RuntimeError):
    pass


class OllamaReference:
    def __init__(self, model: str | None = None, base_url: str | None = None,
                 timeout: int = 180):
        self.model = model or os.environ.get(
            "AVALON_REFERENCE_MODEL", "qwen3:8b")
        self.base_url = (base_url or os.environ.get(
            "AVALON_OLLAMA_URL", "http://127.0.0.1:11434")).rstrip("/")
        self.timeout = timeout

    def answer(self, prompt: str, system: str | None = None,
               max_tokens: int = 256, temperature: float = 0.2,
               think: bool = False) -> str:
        if not prompt.strip():
            raise ValueError("prompt cannot be empty")
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})
        payload = {
            "model": self.model,
            "messages": messages,
            "stream": False,
            "think": think,
            "options": {"temperature": temperature, "num_predict": max_tokens},
        }
        req = urllib.request.Request(
            self.base_url + "/api/chat",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as response:
                result = json.loads(response.read().decode("utf-8"))
        except (OSError, urllib.error.URLError, TimeoutError) as exc:
            raise ReferenceModelError(
                f"Local reference model is unavailable at {self.base_url}: {exc}") from exc
        except (json.JSONDecodeError, KeyError, TypeError) as exc:
            raise ReferenceModelError(f"Invalid response from local Ollama: {exc}") from exc
        message = result.get("message", {})
        content = message.get("content") if isinstance(message, dict) else None
        if result.get("done_reason") == "length":
            raise ReferenceModelError(
                "The reference response reached its token limit; request a shorter answer or raise max_tokens")
        if not isinstance(content, str) or not content.strip():
            raise ReferenceModelError("The local reference model returned an empty response")
        return content.strip()
