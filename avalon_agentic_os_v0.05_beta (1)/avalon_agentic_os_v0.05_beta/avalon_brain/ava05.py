"""Avalon v0.05 beta facade: custom brain, local adapted model, explicit tools.

The merged Avalon-derived checkpoint can answer ordinary language and code requests
locally. The original pretrained base is never loaded for request-time inference.
"""
from __future__ import annotations

import json
import os
import re
import sys
import threading
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OS_ROOT = ROOT / "avalon_agentic_os"
for path in (str(HERE), str(ROOT), str(OS_ROOT)):
    if path not in sys.path:
        sys.path.insert(0, path)

from brain import Brain
from language import (R_CODE_RUN, R_CODE_WRITE, R_FORGET, R_RECALL, R_REMEMBER,
                      R_RESEARCH, R_TEACH, math_probe)
from avalon_computer.agent import LocalToolExecutor

DEFAULT_LOCAL_MODEL_PATH = ROOT / "checkpoints" / "ava_hybrid_qwen3_06b_pilot" / "avalon_model"


class LocalCheckpointError(RuntimeError):
    """A local-only checkpoint or inference dependency is unavailable."""


class Avalon05:
    """Avalon's deterministic brain, local derived model, and own computer.

    Math, memory/teaching, explicit research, and code execution remain on the
    custom Brain path. Ordinary language and unsupported code-generation requests
    can use only the merged local Avalon checkpoint. Web and computer tools are
    never inferred or executed; callers must request them explicitly.
    """

    def __init__(self, data_dir: str | None = None, workspace_dir: str | None = None,
                 allow_network: bool = True, auto_research: bool = True,
                 searxng_url: str | None = None, remote_computer_url: str | None = None,
                 remote_token: str | None = None, local_model_enabled: bool = True,
                 local_model_path: str | os.PathLike[str] | None = None,
                 max_new_tokens: int = 256):
        self.brain = Brain(data_dir=data_dir, allow_network=allow_network,
                           auto_research=auto_research)
        self.tools = LocalToolExecutor(remote_computer_url=remote_computer_url,
                                       remote_token=remote_token,
                                       workspace_dir=workspace_dir,
                                       searxng_url=searxng_url)
        self.local_model_enabled = bool(local_model_enabled)
        configured_path = local_model_path or os.environ.get("AVALON05_LOCAL_MODEL_PATH")
        self.local_model_path = Path(configured_path).expanduser().resolve() if configured_path else DEFAULT_LOCAL_MODEL_PATH
        if not 1 <= int(max_new_tokens) <= 2048:
            raise ValueError("max_new_tokens must be between 1 and 2048")
        self.max_new_tokens = int(max_new_tokens)
        self._model = None
        self._tokenizer = None
        self._model_lock = threading.Lock()

    def think(self, text: str) -> str:
        """Answer without ever calling a hosted model/provider."""
        q = text.strip()
        if not q:
            return "Say something and I'll think about it."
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

        if not self.local_model_enabled:
            return self.brain.think(q).text

        probe = math_probe(q, has_ans=self.brain.last_result is not None)
        if (probe or R_CODE_RUN.search(q) or R_TEACH.search(q) or R_FORGET.search(q)
                or R_RESEARCH.search(q) or R_REMEMBER.search(q) or R_RECALL.search(q)):
            return self.brain.think(q).text
        if R_CODE_WRITE.search(q):
            custom_reply = self.brain.think(q)
            if not custom_reply.text.startswith("I don't have a template for that yet."):
                return custom_reply.text
            return self._generate_local(q)
        known = self.brain.kb.ask(q)
        if known:
            return known.text
        return self._generate_local(q)

    def _load_local_model(self) -> tuple[Any, Any]:
        if self._model is not None and self._tokenizer is not None:
            return self._model, self._tokenizer
        with self._model_lock:
            if self._model is not None and self._tokenizer is not None:
                return self._model, self._tokenizer
            model_dir = self.local_model_path
            manifest_path = model_dir / "avalon_adaptation_manifest.json"
            if not manifest_path.is_file():
                raise LocalCheckpointError(f"Avalon checkpoint manifest not found: {manifest_path}")
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError) as exc:
                raise LocalCheckpointError(f"Could not read Avalon checkpoint manifest: {exc}") from exc
            base_use = str(manifest.get("base_use", "")).lower()
            student_use = str(manifest.get("student_use", "")).lower()
            if (manifest.get("artifact_type") != "avalon_adapted_local_checkpoint"
                    or manifest.get("runtime_routing_changed") is not True
                    or "offline training and research only" not in base_use
                    or "local avalon05 request responder" not in student_use
                    or not re.fullmatch(r"[0-9a-f]{64}", str(manifest.get("merged_weights_sha256", "")))):
                raise LocalCheckpointError(
                    "Checkpoint manifest does not identify an approved local Avalon05 artifact, "
                    "or its pretrained base is not restricted to offline training/research."
                )
            if not (model_dir / "config.json").is_file() or not (model_dir / "model.safetensors").is_file():
                raise LocalCheckpointError(f"Merged Avalon checkpoint files are incomplete: {model_dir}")
            try:
                import torch
                from transformers import AutoModelForCausalLM, AutoTokenizer
            except ImportError as exc:
                raise LocalCheckpointError(
                    "Local inference dependencies are missing. Install the optional local-inference requirements."
                ) from exc
            try:
                tokenizer = AutoTokenizer.from_pretrained(
                    str(model_dir), local_files_only=True, fix_mistral_regex=True
                )
                model = AutoModelForCausalLM.from_pretrained(
                    str(model_dir), local_files_only=True, dtype=torch.float32
                )
                model.to("cpu")
                model.eval()
            except Exception as exc:
                raise LocalCheckpointError(f"Could not load local Avalon checkpoint: {type(exc).__name__}: {exc}") from exc
            self._model, self._tokenizer = model, tokenizer
            return model, tokenizer

    def _generate_local(self, prompt: str) -> str:
        try:
            import torch
            model, tokenizer = self._load_local_model()
            messages = [
                {"role": "system", "content": "You are Avalon, a custom assistant. Answer directly and accurately. Do not claim to use tools unless the user explicitly requested them."},
                {"role": "user", "content": prompt},
            ]
            try:
                rendered = tokenizer.apply_chat_template(
                    messages, tokenize=False, add_generation_prompt=True, enable_thinking=False
                )
            except TypeError:
                rendered = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
            except (AttributeError, ValueError, NotImplementedError):
                rendered = f"### User:\n{prompt}\n### Assistant:\n"
            inputs = tokenizer(rendered, return_tensors="pt", truncation=True, max_length=2048)
            with torch.inference_mode():
                output = model.generate(
                    **inputs, max_new_tokens=self.max_new_tokens, do_sample=False,
                    pad_token_id=tokenizer.eos_token_id,
                )
            generated = output[0, inputs["input_ids"].shape[1]:]
            answer = tokenizer.decode(generated, skip_special_tokens=True).strip()
            return answer or "The local Avalon checkpoint returned an empty answer."
        except LocalCheckpointError as exc:
            return f"Local Avalon model unavailable: {exc}"
        except Exception as exc:
            return f"Local Avalon inference failed: {type(exc).__name__}: {exc}"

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
