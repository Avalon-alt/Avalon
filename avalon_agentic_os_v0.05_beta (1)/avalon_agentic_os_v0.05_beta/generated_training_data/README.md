# Unreviewed Qwen teacher targets

`qwen3_teacher_targets_unreviewed.jsonl` contains six prompt/response candidates generated on 2026-12-17 by the local `qwen3:8b` model from the curated prompt template in `avalon_agentic_os/scripts/distillation_prompts.example.jsonl`.

The model was started only for this explicit offline data-generation run. Avalon05 did not use it to answer runtime requests, and the Ollama container has since been stopped. All records contain `reviewed: false`. They were used in a small two-epoch SFT experiment; see `../checkpoints/offline_qwen_distill_beta_6examples/training_run.json` for its parameters and measured losses.

Before any further training, check each answer against its prompt. Review the generated code in a safe environment, verify the arithmetic and reasoning, and correct unsupported or vague claims. Six examples are only a tiny seed set and cannot teach broad capability by themselves.

The records include the `prompt` and `response` fields consumed by `avalon_frontier.train_sft`. The experiment initialized a custom Frontier model from random weights and created a tokenizer from these examples. The Qwen GGUF is not a compatible Frontier checkpoint.
