"""Offline LoRA SFT for an Avalon-adapted local model derived from a local base.

The pretrained base is loaded from a required local directory with
local_files_only=True. This script never calls a model-serving API. It requires a
JSONL dataset with explicit train/validation splits and verified source licensing.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
from typing import Any

import torch
from peft import LoraConfig, TaskType, get_peft_model
from transformers import (AutoModelForCausalLM, AutoTokenizer, DataCollator,
                          Trainer, TrainingArguments, set_seed)

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BASE = ROOT / "models" / "avalon_offline_training" / "qwen3-0.6b-base"
DEFAULT_DATA = ROOT / "generated_training_data" / "ava_hybrid_sft" / "smoltalk_sample.jsonl"
DEFAULT_OUTPUT = ROOT / "checkpoints" / "ava_hybrid_qwen3_06b_pilot"
ALLOWED_DATASET_SUBSETS = {"smol-magpie-ultra", "smol-constraints"}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def load_records(path: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    train: list[dict[str, Any]] = []
    valid: list[dict[str, Any]] = []
    seen: set[str] = set()
    with path.open(encoding="utf-8") as f:
        for line_no, line in enumerate(f, 1):
            if not line.strip():
                continue
            row = json.loads(line)
            if row.get("license_verified") is not True:
                raise ValueError(f"line {line_no}: license_verified must be true")
            subset = row.get("source_subset")
            if row.get("source_dataset") != "HuggingFaceTB/smoltalk" or subset not in ALLOWED_DATASET_SUBSETS:
                raise ValueError(f"line {line_no}: only the verified Apache-2.0 SmolTalk new subsets are allowed")
            if row.get("license") != "Apache-2.0":
                raise ValueError(f"line {line_no}: expected Apache-2.0 dataset license metadata")
            if subset == "smol-magpie-ultra" and row.get("source_quality") != "good":
                raise ValueError(f"line {line_no}: smol-magpie-ultra requires source_quality=good")
            messages = row.get("messages")
            if not isinstance(messages, list) or not messages:
                raise ValueError(f"line {line_no}: messages must be a non-empty list")
            if row.get("split") not in {"train", "validation"}:
                raise ValueError(f"line {line_no}: split must be train or validation")
            sample_id = str(row.get("sample_id", ""))
            if not sample_id or sample_id in seen:
                raise ValueError(f"line {line_no}: missing or duplicate sample_id")
            seen.add(sample_id)
            (train if row["split"] == "train" else valid).append(row)
    if not train or not valid:
        raise ValueError("Both train and validation splits must be non-empty")
    return train, valid


def apply_chat_template(tokenizer, messages: list[dict[str, str]], add_generation_prompt: bool) -> list[int]:
    kwargs = dict(tokenize=True, add_generation_prompt=add_generation_prompt)
    try:
        result = tokenizer.apply_chat_template(messages, enable_thinking=False, **kwargs)
    except TypeError:
        result = tokenizer.apply_chat_template(messages, **kwargs)
    if isinstance(result, dict):
        result = result["input_ids"]
    if result and isinstance(result[0], list):
        result = result[0]
    return list(result)


def encode_records(rows: list[dict[str, Any]], tokenizer, max_seq_len: int) -> list[dict[str, list[int]]]:
    encoded: list[dict[str, list[int]]] = []
    skipped = 0
    for row in rows:
        messages = row["messages"]
        # Each assistant turn is its own target, with preceding dialogue as context.
        for idx, message in enumerate(messages):
            if not isinstance(message, dict) or message.get("role") != "assistant":
                continue
            target_text = message.get("content")
            if not isinstance(target_text, str) or not target_text.strip():
                continue
            prefix_messages = messages[:idx]
            if not any(isinstance(m, dict) and m.get("role") == "user" for m in prefix_messages):
                continue
            prefix = apply_chat_template(tokenizer, prefix_messages, add_generation_prompt=True)
            full = apply_chat_template(tokenizer, messages[:idx + 1], add_generation_prompt=False)
            # Find the exact shared token prefix in case the chat template has a boundary nuance.
            common = 0
            for a, b in zip(prefix, full):
                if a != b:
                    break
                common += 1
            prefix_len = common
            if prefix_len < 2 or prefix_len >= min(len(full), max_seq_len):
                skipped += 1
                continue
            ids = full[:max_seq_len]
            labels = [-100] * prefix_len + ids[prefix_len:]
            if not any(token != -100 for token in labels):
                skipped += 1
                continue
            encoded.append({"input_ids": ids, "labels": labels, "attention_mask": [1] * len(ids)})
    if not encoded:
        raise ValueError("No usable assistant turns after chat-template encoding")
    print(f"Encoded {len(encoded)} assistant turns; skipped {skipped} long/invalid turns")
    return encoded


class CausalSFTDataset(torch.utils.data.Dataset):
    def __init__(self, rows):
        self.rows = rows
    def __len__(self):
        return len(self.rows)
    def __getitem__(self, index):
        return self.rows[index]


class MaskedCollator(DataCollator):
    def __init__(self, pad_id: int):
        self.pad_id = pad_id
    def __call__(self, features):
        max_len = max(len(x["input_ids"]) for x in features)
        input_ids, labels, masks = [], [], []
        for item in features:
            pad = max_len - len(item["input_ids"])
            input_ids.append(item["input_ids"] + [self.pad_id] * pad)
            labels.append(item["labels"] + [-100] * pad)
            masks.append(item["attention_mask"] + [0] * pad)
        return {
            "input_ids": torch.tensor(input_ids, dtype=torch.long),
            "labels": torch.tensor(labels, dtype=torch.long),
            "attention_mask": torch.tensor(masks, dtype=torch.long),
        }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-dir", type=Path, default=DEFAULT_BASE)
    parser.add_argument("--data-jsonl", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--epochs", type=float, default=1.0)
    parser.add_argument("--max-seq-len", type=int, default=512)
    parser.add_argument("--learning-rate", type=float, default=1e-4)
    parser.add_argument("--batch-size", type=int, default=1)
    parser.add_argument("--grad-accumulation", type=int, default=8)
    parser.add_argument("--seed", type=int, default=20261217)
    parser.add_argument("--lora-rank", type=int, default=8)
    args = parser.parse_args()

    base = args.base_dir.resolve()
    approved_base_root = (ROOT / "models" / "avalon_offline_training").resolve()
    if not base.is_relative_to(approved_base_root):
        raise ValueError(f"Base must be in offline training store: {approved_base_root}")
    for required in ("config.json", "model.safetensors", "tokenizer.json"):
        if not (base / required).is_file():
            raise FileNotFoundError(f"Missing local base artifact: {base / required}")
    data_path = args.data_jsonl.resolve()
    if not data_path.is_file():
        raise FileNotFoundError(f"Training JSONL not found: {data_path}")

    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["HF_DATASETS_OFFLINE"] = "1"
    set_seed(args.seed)
    train_rows, valid_rows = load_records(data_path)
    tokenizer = AutoTokenizer.from_pretrained(str(base), local_files_only=True)
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token = tokenizer.eos_token
    train = encode_records(train_rows, tokenizer, args.max_seq_len)
    valid = encode_records(valid_rows, tokenizer, args.max_seq_len)

    model = AutoModelForCausalLM.from_pretrained(
        str(base), local_files_only=True, dtype=torch.float32, low_cpu_mem_usage=True
    )
    model.config.use_cache = False
    model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
    if hasattr(model, "enable_input_require_grads"):
        model.enable_input_require_grads()
    lora_targets = ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]
    model = get_peft_model(model, LoraConfig(
        task_type=TaskType.CAUSAL_LM,
        r=args.lora_rank,
        lora_alpha=args.lora_rank * 2,
        lora_dropout=0.05,
        target_modules=lora_targets,
        bias="none",
    ))
    model.print_trainable_parameters()
    if not any(p.requires_grad for p in model.parameters()):
        raise RuntimeError("No trainable LoRA parameters found")
    if torch.cuda.is_available():
        raise RuntimeError("This first pilot is deliberately CPU-only; refusing to use a GPU implicitly")

    output = args.output_dir.resolve()
    adapter_dir = output / "adapter"
    merged_dir = output / "avalon_model"
    train_args = TrainingArguments(
        output_dir=str(output / "trainer_state"),
        num_train_epochs=args.epochs,
        per_device_train_batch_size=args.batch_size,
        per_device_eval_batch_size=args.batch_size,
        gradient_accumulation_steps=args.grad_accumulation,
        learning_rate=args.learning_rate,
        warmup_ratio=0.03,
        weight_decay=0.01,
        max_grad_norm=1.0,
        logging_steps=10,
        eval_strategy="epoch",
        save_strategy="epoch",
        save_total_limit=1,
        load_best_model_at_end=True,
        use_cpu=True,
        dataloader_num_workers=0,
        dataloader_pin_memory=False,
        report_to="none",
        seed=args.seed,
        data_seed=args.seed,
    )
    trainer = Trainer(
        model=model,
        args=train_args,
        train_dataset=CausalSFTDataset(train),
        eval_dataset=CausalSFTDataset(valid),
        data_collator=MaskedCollator(tokenizer.pad_token_id),
        processing_class=tokenizer,
    )
    before = trainer.evaluate(metric_key_prefix="baseline")
    train_result = trainer.train()
    after = trainer.evaluate(metric_key_prefix="final")

    adapter_dir.mkdir(parents=True, exist_ok=True)
    trainer.model.save_pretrained(adapter_dir, safe_serialization=True)
    tokenizer.save_pretrained(adapter_dir)
    merged = trainer.model.merge_and_unload()
    merged.config.use_cache = True
    merged_dir.mkdir(parents=True, exist_ok=True)
    merged.save_pretrained(merged_dir, safe_serialization=True)
    tokenizer.save_pretrained(merged_dir)
    (merged_dir / "LICENSE_QWEN3").write_bytes((base / "LICENSE").read_bytes())

    manifest = {
        "artifact_type": "avalon_adapted_local_checkpoint",
        "base_model": "Qwen/Qwen3-0.6B-Base",
        "base_model_path": str(base.relative_to(ROOT)),
        "base_weights_sha256": sha256_file(base / "model.safetensors"),
        "base_license": "Apache-2.0",
        "base_use": "offline training and research only; not used as a hosted or request-time provider",
        "student_use": "local Avalon hybrid research checkpoint; not approved for production",
        "architecture_relation": "Qwen3 decoder-only transformer; separate from Avalon Frontier MLA+MoE implementation",
        "dataset_path": str(data_path.relative_to(ROOT)),
        "dataset_sha256": sha256_file(data_path),
        "merged_weights_sha256": sha256_file(merged_dir / "model.safetensors"),
        "merged_weights_dtype": "float32",
        "dataset_examples": {"train_records": len(train_rows), "validation_records": len(valid_rows), "train_turns": len(train), "validation_turns": len(valid)},
        "dataset_notice": "SmolTalk Apache-2.0 subsets; sample contents have not all been manually reviewed.",
        "epochs": args.epochs,
        "max_seq_len": args.max_seq_len,
        "learning_rate": args.learning_rate,
        "lora_rank": args.lora_rank,
        "seed": args.seed,
        "baseline_validation_loss": before.get("baseline_loss"),
        "final_validation_loss": after.get("final_loss"),
        "train_metrics": train_result.metrics,
        "final_metrics": after,
        "runtime_routing_changed": False,
        "held_out_benchmark_evaluation": False,
    }
    (merged_dir / "avalon_adaptation_manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Saved adapter: {adapter_dir}")
    print(f"Saved merged Avalon research checkpoint: {merged_dir}")
    print(f"Validation loss: {manifest['baseline_validation_loss']} -> {manifest['final_validation_loss']}")


if __name__ == "__main__":
    main()
