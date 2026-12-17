# Avalon Agentic OS v0.05 Beta

Avalon is a custom project, not a wrapper around a hosted or local LLM provider. The `Avalon05` runtime does **not** call Qwen or another language model to answer requests. Its user-facing behavior comes from the deterministic brain plus explicitly invoked internet/computer tools. The Frontier neural architecture is custom. Its tracked beta preset starts randomly, and the small experimental SFT checkpoint is not a capable pretrained assistant.

## Current capabilities

- **Internet:** explicit public-web search and URL-reading tools. Search breadth depends on configured SearXNG/DuckDuckGo sources; the sandbox fallback previously returned limited results.
- **Computer:** workspace file operations, shell, browser automation, and a virtual desktop through the agent-computer service. The tool layer has explicit approval gates. Shell/Python execution is not a hardened security sandbox.
- **Math and code:** deterministic exact arithmetic and selected symbolic/numerical operations, small-knowledge retrieval, and a few code templates. Avalon does not reliably generate arbitrary code or have general reasoning/comprehension capability.
- **Frontier model:** a custom MLA + MoE architecture with training scaffolding. The beta preset has about 6.9M parameters. A separate 6.745M-parameter checkpoint was trained for two epochs on six unreviewed Qwen targets; see `checkpoints/offline_qwen_distill_beta_6examples/training_run.json`. This tiny experiment is likely to overfit and is not a general-purpose assistant.

The deterministic `avalon_brain/brain.py` does not call the Frontier neural model. The explicit tool layer is separate as well; free-form text does not trigger shell execution.

## Qwen weights: offline training material only

The local Qwen3-8B GGUF weights are **not** Avalon's runtime backend and are not loaded into the custom Frontier model. Their architecture/checkpoint formats are incompatible. Qwen was invoked only as a local offline teacher to generate candidate prompt/response targets. A two-epoch SFT experiment then trained a random-initialized custom Frontier beta model on those six unreviewed targets. This is teacher-data distillation, not direct weight transfer or fine-tuning of pretrained Avalon weights.

A starter prompt set is at `avalon_agentic_os/scripts/distillation_prompts.example.jsonl`. With the local Ollama model deliberately started for this one-time data-generation job, use:

```bash
python3 avalon_agentic_os/scripts/distill_qwen_to_avalon.py \
  --input-jsonl avalon_agentic_os/scripts/distillation_prompts.example.jsonl \
  --output-jsonl data/qwen_teacher_targets.jsonl
```

The utility requires local Ollama at `127.0.0.1:11434` and the requested teacher model to be available there. It is not imported by `Avalon05`; it writes candidate SFT records only. Six unreviewed candidates are saved at `generated_training_data/qwen3_teacher_targets_unreviewed.jsonl`; see that folder's README. The SFT run used a tokenizer and random-start checkpoint created for this dataset. Its final checkpoint and run metadata are in `checkpoints/offline_qwen_distill_beta_6examples/`. The same-example loss decreased, but there was no held-out evaluation. The six targets remain unreviewed, and no capability gain is claimed. The current sandbox has no GPU, so larger custom-model training remains impractical here.

Weight provenance, Apache-2.0 license details, and SHA-256 are recorded in `models/qwen_reference/REFERENCE.md`. The source ZIP excludes GGUF weights, trained checkpoint binaries, Ollama's internal store, and virtual environments. Historical Qwen smoke-test artifacts record responses through the removed fallback, not current Avalon runtime behavior.

## Run verification

```bash
# Brain and facade tests
cd avalon_brain
python3 -m unittest -v test_avalon.py test_ava05.py

# Agent/web/computer checks
cd ../avalon_agentic_os
python3 tests/verify_agentic.py

# Custom Frontier model/training checks (requires PyTorch and NumPy)
OMP_NUM_THREADS=2 MKL_NUM_THREADS=2 python3 tests/verify_all.py
```

If PyTorch is missing, use an isolated CPU-only environment from the project root:

```bash
python3 -m venv .venv
.venv/bin/pip install --index-url https://download.pytorch.org/whl/cpu torch numpy
OMP_NUM_THREADS=2 MKL_NUM_THREADS=2 .venv/bin/python avalon_agentic_os/tests/verify_all.py
```

## Start the own-computer services

Install Docker Compose, then:

```bash
cd avalon_agentic_os/docker
export AVALON_COMPUTER_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
docker compose up --build
```

Use the facade from the project root:

```python
from avalon_brain.ava05 import Avalon05

ava = Avalon05(allow_network=True, searxng_url="http://localhost:8080")
print(ava.think("what is 15% of 80"))
print(ava.think("search the web for Python documentation"))
print(ava.tool("write_file", path="hello.txt", content="Hello from Avalon"))
```

Direct search/page-read routing is disabled when `allow_network=False`. That flag is not an OS egress firewall. Explicit `tool()` calls preserve the included approval policy. Never expose the no-password VNC service publicly; add strong authentication, network isolation, and a hardened execution boundary before remote or multi-user use.

## Verification and limits

After removing the provider fallback and again after the SFT trainer logging update, 28 brain/facade tests, 5 agent/web/computer suites, and 8 Frontier suites passed. The GRPO smoke step was skipped as designed. Earlier Qwen trials went through the removed fallback and came from Qwen, not Avalon's custom Frontier weights. The six new teacher targets remain unreviewed and were used only in the limited experiment described above.

Avalon v0.05 is not close to GPT-6.0 or Claude Opus 5.4 based on available evidence. Getting substantially closer requires a compatible training pipeline, curated and licensed data, suitable accelerator compute, held-out evaluations, robust tool-use training, and safety work. Treat this as an experimental beta, not a frontier assistant.
