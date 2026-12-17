# Offline Qwen teacher weights for Avalon training

These are third-party weights. They are not Avalon-trained weights and are never used by Avalon's request-serving runtime. The Qwen3-8B GGUF may be started locally for an explicit, offline job that generates candidate supervised fine-tuning targets for the custom Avalon Frontier model.

## Qwen3-8B GGUF Q4_K_M

- Official GGUF repository: https://huggingface.co/Qwen/Qwen3-8B-GGUF
- Original model card: https://huggingface.co/Qwen/Qwen3-8B
- License: Apache-2.0. Local copy: `LICENSE_QWEN3`; model card: `QWEN3-8B-GGUF-MODEL-CARD.md`.
- Local file: `qwen3-8b-q4_k_m.gguf` (5,225,374,496 bytes).
- SHA-256: `a3de86cd1c132c822487ededd47a324c50491393e6565cd14bafa40d0b8e686f`.
- Ollama model ID used for explicit offline target generation: `qwen3:8b`.

The model's GGUF tensors are not compatible with Avalon's custom MLA + MoE Frontier architecture. Avalon used Qwen only as an offline teacher for candidate prompt/response data; this is not direct weight transfer. Six unreviewed records are saved in `generated_training_data/qwen3_teacher_targets_unreviewed.jsonl`. A random-start 6.745M Frontier model was trained on them for two epochs; its experimental checkpoint is in `checkpoints/offline_qwen_distill_beta_6examples/`. The run had no held-out evaluation and is not a capable pretrained model.

## Historical trials and other local references

`qwen3_8b_smoke_test.json` and `qwen3_8b_live_research.json` are historical records of earlier Qwen inference trials, before the runtime fallback was removed. The answers in them came from Qwen, not Avalon's custom model. Smaller Qwen2.5 model files may also be present locally, but they are not used by Avalon at runtime or by the current distillation script.

The local Ollama container used for the old trials is stopped. The source ZIP excludes model binaries and Ollama's internal store. All model outputs are unverified until reviewed.
