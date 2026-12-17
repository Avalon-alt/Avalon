# Avalon Agentic OS v0.2 — The Brain + Web Search + Own Virtual Computer

Everything lives in one self-hosted repo with **zero external AI providers and zero borrowed weights**:

## 1. Where Is the Brain? (`avalon_frontier/`)
The neural brain itself lives in **`avalon_frontier/`**:
- `model.py` — Sparse MoE + Multi-Head Latent Attention (MLA) + RoPE + SwiGLU + RMSNorm + QK-Norm
- `muon.py` — Hybrid Muon (Newton-Schulz orthogonalized momentum) + AdamW optimizer
- `tokenizer.py` — Custom Byte-Level BPE with `<|think|>`, `<|/think|>`, `<|tool_call|>`, `<|/tool_call|>`, `<|tool_result|>`, `<|/tool_result|>`
- `train_pretrain.py` — `torchrun` DDP multi-GPU pretraining (`uint32` memmap shards, AMP, resumable checkpoints)
- `train_sft.py` — Prompt-masked SFT (teaches Avalon reasoning & tool use)
- `train_rlvr.py` + `verifiers.py` — Critic-free GRPO / RLVR post-training with math & Python unit-test rewards
- `inference.py` — Cached inference engine

> **Reminder:** Right now this repo is the **empty brain architecture + live tools**. Avalon only becomes smart after pretraining on curated datasets and running SFT + RLVR on your GPUs.

## 2. Web Search (`avalon_computer/web_search.py`)
- Queries your self-hosted **SearXNG** JSON API (`SEARXNG_URL=http://searxng:8080`, zero API fees).
- Falls back cleanly to DuckDuckGo HTML parsing + Wikipedia REST API if SearXNG isn't started yet.
- Fetches URLs with **SSRF protection** (blocks `localhost`, RFC1918 private IPs, `169.254.169.254` metadata, and non-HTTP schemes) and extracts clean text.

## 3. Avalon's Own Virtual Computer (`avalon_computer/` + `docker/`)
- `sandbox.py` — Persistent workspace (`read_file`, `write_file`, `list_files`, `bash`) with path-traversal protection.
- `browser.py` — Headless Chromium controller via Playwright (`browser_open`, `browser_click`, `browser_fill`, `browser_screenshot`).
- `desktop.py` — Virtual X11 GUI desktop controller via `xdotool` / `scrot` (`desktop_screenshot`, `desktop_click`, `desktop_type`, `desktop_key`, `desktop_scroll`).
- `approvals.py` — Human-in-the-loop approval gate (pauses destructive shell commands and hands off CAPTCHAs/logins).
- `agent.py` — Autonomous multi-step ReAct loop connecting `avalon_frontier` to all web & computer tools.
- `docker/docker-compose.yml` — Boots **SearXNG + isolated Linux desktop computer (`noVNC` live screen view at `http://localhost:6080/vnc.html`) + Avalon Brain API (`:8000`)**.
  - *For multi-user public internet deployment at scale:* upgrade the container layer to hardware-isolated **Firecracker microVMs** (e.g., self-hosted open-source E2B) or gVisor (Beam `beta9`).

## Quick Start
```bash
pip install -r requirements.txt

# 1. Verify Brain (8 tests) + Web Search & Computer Agent (5 tests)
python tests/verify_all.py
python tests/verify_agentic.py

# 2. Generate tool-use / computer-use SFT seed traces
python scripts/make_computer_sft.py --out data/computer_sft.jsonl

# 3. Boot Avalon's live SearXNG + Virtual Desktop Computer + Brain API
cd docker && docker compose up --build
# Watch Avalon's desktop live in your browser: http://localhost:6080/vnc.html
```

