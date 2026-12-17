# Offline pretrained-base adaptation for Avalon

This is a separate, offline training path. It does not replace the custom Avalon Frontier architecture or add a hosted Qwen/provider route. The user-authorized merged Avalon-derived checkpoint can answer suitable requests locally inside `Avalon05`.

## Selected pilot base

The pilot base is `Qwen/Qwen3-0.6B-Base`, downloaded to `models/avalon_offline_training/qwen3-0.6b-base/`. Its official model card identifies a 0.6B-parameter pretrained causal language model and Apache-2.0 license. The base is training/research material only. Ava05 request-time inference loads only the merged Avalon-derived checkpoint with `local_files_only=True`.

The base architecture is Qwen3, not Avalon Frontier. Frontier uses custom MLA + MoE layers and its own tokenizer, so this base cannot be loaded by Frontier's `AvalonFrontierModel` or `AvalonEngine`. Ava05 keeps deterministic math, memory/teaching, explicit research, and code execution on its custom brain. Suitable ordinary language and unsupported code-generation requests route to the separate, locally loaded Avalon-derived checkpoint. Web and computer tools remain explicit and are never executed by the model.

## Training data

`prepare_smoltalk_sft.py` streams two new SmolTalk subsets named in Hugging Face's dataset card as Apache-2.0: `smol-magpie-ultra` and `smol-constraints`. It excludes the card's existing public-source mixtures, whose licenses are inherited from their original datasets. Spot-checks found a hallucination in `smol-summarize`, an unsupported added outcome in `smol-rewrite`, and misleading science/missing-data statements in the retained sources. The summary and rewrite subsets are excluded. The sampler screens the two identified retained-source topics and filters Magpie to source-provided `quality == good`. Other sampled content remains synthetic and is not all manually reviewed.

Official sources:

- Model card: <https://huggingface.co/Qwen/Qwen3-0.6B-Base>
- Model license: <https://huggingface.co/Qwen/Qwen3-0.6B-Base/blob/main/LICENSE>
- Dataset card: <https://huggingface.co/datasets/HuggingFaceTB/smoltalk>

## Pilot commands

From the project root, install the optional training dependencies listed in `requirements-adaptation.txt`, then prepare a small sample:

```bash
.venv/bin/python avalon_agentic_os/avalon_adaptation/prepare_smoltalk_sft.py \
  --per-subset 160 \
  --output generated_training_data/ava_hybrid_sft/smoltalk_sample.jsonl
```

Review a stratified sample and remove unsuitable records before training locally:

```bash
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 HF_DATASETS_OFFLINE=1 \
OMP_NUM_THREADS=2 MKL_NUM_THREADS=2 .venv/bin/python \
  avalon_agentic_os/avalon_adaptation/train_lora.py \
  --data-jsonl generated_training_data/ava_hybrid_sft/smoltalk_sample.jsonl \
  --epochs 1 --max-seq-len 512 --batch-size 1 --grad-accumulation 8
```

The trainer checks the local base path, permits only the verified Apache-2.0 dataset subsets, uses LoRA, masks prompt tokens from the loss, requires non-empty train and validation splits, evaluates validation loss before and after training, and exports a merged checkpoint with its own provenance manifest and license. It intentionally refuses to switch to GPU implicitly.

## Local Ava05 inference

Install the optional dependencies from `requirements-local-inference.txt` in addition to the main runtime requirements. Model and tokenizer loading is lazy, uses CPU inference, and sets `local_files_only=True`. The default artifact path is `checkpoints/ava_hybrid_qwen3_06b_pilot/avalon_model/`; Ava05 checks the adjacent manifest and merged model files before loading. Set `local_model_enabled=False` to disable this route, or pass `local_model_path=...` (or set `AVALON05_LOCAL_MODEL_PATH`) to select another manifest-bearing Avalon-derived checkpoint. No hosted model API is called, and there is no fallback to a provider.

## Executed pilot

The one-epoch CPU pilot used 288 training and 32 in-source validation dialogues. Validation loss changed from 1.2197 to 1.0424, but an exact-format prompt probe failed. The checkpoint is wired into Ava05 as a local pilot responder; this routing is not evidence of broad capability or production readiness. See `generated_training_data/ava_hybrid_sft/pilot_results.md` for the run configuration, data audit, test results, and weight hashes.

## Limits and readiness

A 0.6B pilot can validate data handling, local fine-tuning, export, and local request routing. It does not make Avalon a frontier or generally reliable assistant. The in-source validation split is not an independent capability benchmark. The current environment is CPU-only, and this integration applies to this Ava05 source tree; it does not deploy to a separate Ava 0.05 lab.
