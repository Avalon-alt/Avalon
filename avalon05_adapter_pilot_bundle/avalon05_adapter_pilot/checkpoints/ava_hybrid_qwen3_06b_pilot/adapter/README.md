# Avalon05 LoRA adapter pilot

This directory contains the LoRA adapter weights and matching tokenizer assets produced for the Avalon05 offline adaptation pilot.

## Contents and use

For PEFT loading, the essential files are `adapter_config.json` and `adapter_model.safetensors`. The matching tokenizer files are included so this package preserves the tokenizer and chat template used during training. The original base checkpoint is not included.

The adapter configuration names the base by a project-relative local path: `models/avalon_offline_training/qwen3-0.6b-base`. Place the exact matching base checkpoint there, or explicitly supply its local path when loading the adapter. The base model is reserved for offline training/research. Use local checkpoint loading and offline flags; do not use a hosted provider or hosted inference route.

This adapter is for training and research workflows. Ava05’s local request-time responder uses the separately merged Avalon-derived checkpoint, not this adapter alone. That merged checkpoint is not included in this adapter package.

## Provenance

- Base: Qwen3-0.6B-Base, Apache-2.0
- Base weights SHA-256: `cd2a512003e2f9f3cd3c32a9c3573f820bb28c940f73c57b1ddaa983d9223eba`
- Adapter method: LoRA, rank 8, alpha 16
- Train records: 288; in-source validation records: 32
- Epochs: 1; maximum sequence length: 384
- Dataset sample SHA-256: `197b85949c74b189d2bf3d233bde911c6b05e645b6d799876c20320d153aed3b`
- Training software: Transformers 4.57.6, PEFT 0.22.0

The complete adaptation manifest is included as `avalon_adaptation_manifest.json`. The Qwen3 license is included as `LICENSE_QWEN3`.

## Known limits

This was a small CPU pilot, not a broad capability evaluation. An exact-format instruction probe failed. The training sample and in-source validation split do not establish general-purpose reliability.
