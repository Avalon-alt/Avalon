#!/usr/bin/env python3
"""One-off LoRA run (CPU or GPU) on filtered SmolTalk (Apache-2.0 subsets), with before/after comparison.

Run inside a container that has a clone of this repo:
  python scripts/train/train_ava.py --out /vol/run1 [--smoke]

Compares base, the previous pilot adapter and the new adapter on (1) held-out
SmolTalk loss and (2) the repo's eval prompts (lenient "gold appears" scoring).
Nothing here changes the production runtime.
"""
import argparse
import hashlib
import contextlib
import json
import os
import random
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts/eval"))
from eval_adapter import ADAPTER as OLD_ADAPTER, load_items, norm  # noqa: E402
# eval_adapter forces offline mode on import; this script has to download the base and data.
os.environ.pop("HF_HUB_OFFLINE", None)

SEED = 20261223
BASE = "Qwen/Qwen3-0.6B-Base"
MAX_LEN = 1024


def known_prompts():
    """User prompts that must not enter the new train/validation sample."""
    seen = set()
    old = ROOT.glob("**/smoltalk_sample.jsonl")
    for path in [*(ROOT / "data/training").glob("*.jsonl"), *old]:
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                seen.update(norm(m["content"]) for m in json.loads(line).get("messages", []) if m.get("role") == "user")
    for name in ("heldout", "robustness", "fresh"):
        for line in (ROOT / f"data/eval/{name}.jsonl").read_text(encoding="utf-8").splitlines():
            if line.strip():
                seen.add(norm(json.loads(line)["prompt"]))
    return seen


def sample_rows(n_magpie, n_constraints, n_valid):
    from datasets import load_dataset

    seen = known_prompts()
    train, valid = [], []
    for subset, wanted, held in (("smol-magpie-ultra", n_magpie, n_valid * 3 // 4), ("smol-constraints", n_constraints, n_valid // 4)):
        data = load_dataset("HuggingFaceTB/smoltalk", subset, split="train").shuffle(seed=SEED)
        picked = []
        for row in data:
            if subset == "smol-magpie-ultra" and row.get("quality") != "good":
                continue
            messages = row["messages"]
            users = [norm(m["content"]) for m in messages if m["role"] == "user"]
            replies = [m["content"].strip() for m in messages if m["role"] == "assistant"]
            if not users or not replies or not all(replies) or any(u in seen for u in users):
                continue
            seen.update(users)
            picked.append([{"role": m["role"], "content": m["content"]} for m in messages])
            if len(picked) == wanted + held:
                break
        valid += picked[:held]
        train += picked[held:]
        print(f"{subset}: {len(picked) - held} train, {held} validation", flush=True)
    return train, valid


def encode(rows, tokenizer, max_len):
    def ids(messages, prompt):
        text = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=prompt, enable_thinking=False)
        return tokenizer(text, add_special_tokens=False)["input_ids"]

    out = []
    for messages in rows:
        for i, message in enumerate(messages):
            if message["role"] != "assistant":
                continue
            prefix, full = ids(messages[:i], True), ids(messages[: i + 1], False)
            common = 0
            while common < min(len(prefix), len(full)) and prefix[common] == full[common]:
                common += 1
            # Skip turns that would be cut off, so the model never learns truncated answers.
            if 1 < common < len(full) <= max_len:
                out.append({"input_ids": full, "labels": [-100] * common + full[common:]})
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--smoke", action="store_true")
    parser.add_argument("--train-minutes", type=float, default=25)
    parser.add_argument("--eval-items", type=int, default=0)
    args = parser.parse_args()

    # Reduces fragmentation on small GPUs; must be set before torch is imported.
    os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")
    import torch
    from huggingface_hub import snapshot_download
    from peft import LoraConfig, PeftModel, TaskType, get_peft_model
    from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainerCallback, TrainingArguments, set_seed

    cuda = torch.cuda.is_available()
    device = "cuda" if cuda else "cpu"
    amp = (lambda: torch.autocast("cuda", dtype=torch.float16)) if cuda else contextlib.nullcontext
    if not cuda:
        # Containers can report the host's core count, which oversubscribes threads.
        torch.set_num_threads(int(os.environ.get("TORCH_THREADS", "8")))
    set_seed(SEED)
    random.seed(SEED)
    args.out.mkdir(parents=True, exist_ok=True)
    base_dir = Path(snapshot_download(BASE))
    manifest = json.loads((OLD_ADAPTER / "avalon_adaptation_manifest.json").read_text())
    digest = hashlib.sha256()
    with (base_dir / "model.safetensors").open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    if digest.hexdigest() != manifest["base_weights_sha256"]:
        raise SystemExit("Base weights differ from the pilot's recorded SHA-256.")

    tokenizer = AutoTokenizer.from_pretrained(base_dir)
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token = tokenizer.eos_token
    pad = tokenizer.pad_token_id
    # Chat turns end with <|im_end|>, but this base tokenizer's default stop is <|endoftext|>.
    stop = [tokenizer.convert_tokens_to_ids("<|im_end|>"), tokenizer.eos_token_id]
    train_rows, valid_rows = sample_rows(*((24, 8, 8) if args.smoke else (4000, 1000, 400) if cuda else (1800, 400, 100)))
    max_len = MAX_LEN if cuda else 768  # shorter turns keep CPU steps affordable
    train, valid = encode(train_rows, tokenizer, max_len), encode(valid_rows, tokenizer, max_len)
    print(f"turns: {len(train)} train, {len(valid)} validation", flush=True)

    def collate(batch):
        width = max(len(x["input_ids"]) for x in batch)
        row = lambda x, key, fill: x[key] + [fill] * (width - len(x[key]))
        return {
            "input_ids": torch.tensor([row(x, "input_ids", pad) for x in batch]),
            "labels": torch.tensor([row(x, "labels", -100) for x in batch]),
            "attention_mask": torch.tensor([[1] * len(x["input_ids"]) + [0] * (width - len(x["input_ids"])) for x in batch]),
        }

    def load_base():
        return AutoModelForCausalLM.from_pretrained(base_dir, dtype=torch.float32).to(device)

    def val_loss(model):
        model.eval()
        total = count = 0
        if cuda:
            torch.cuda.empty_cache()
        # The loss holds batch x length x vocabulary floats, so keep batches small.
        for i in range(0, len(valid), 2):
            batch = {k: v.to(device) for k, v in collate(valid[i : i + 2]).items()}
            tokens = int((batch["labels"][:, 1:] != -100).sum())
            with torch.no_grad(), amp():
                total += float(model(**batch, use_cache=False).loss) * tokens
            count += tokens
        return total / count

    items = load_items()
    limit = 16 if args.smoke else args.eval_items
    if limit:
        items = items[:: max(1, len(items) // limit)][:limit]

    def answers(model):
        model.eval()
        tokenizer.padding_side = "left"
        results = []
        for i in range(0, len(items), 16):
            chunk = items[i : i + 16]
            texts = [tokenizer.apply_chat_template([{"role": "user", "content": x["prompt"]}], tokenize=False, add_generation_prompt=True, enable_thinking=False) for x in chunk]
            inputs = tokenizer(texts, return_tensors="pt", padding=True, add_special_tokens=False).to(device)
            with torch.no_grad(), amp():
                output = model.generate(**inputs, max_new_tokens=96, do_sample=False, pad_token_id=pad, eos_token_id=stop)
            for item, sequence in zip(chunk, output):
                reply = tokenizer.decode(sequence[inputs["input_ids"].shape[1] :], skip_special_tokens=True)
                ok = re.search(rf"(?<![\w.]){re.escape(norm(item['gold']))}(?!\w|\.\d)", norm(reply))
                results.append({"id": item["id"], "prompt": item["prompt"], "ok": bool(ok), "reply": reply})
        tokenizer.padding_side = "right"
        return results

    report = {"base_model": BASE, "train_turns": len(train), "valid_turns": len(valid), "models": {}}

    def record(name, model):
        results = answers(model)
        report["models"][name] = {"val_loss": val_loss(model), "passed": sum(r["ok"] for r in results), "total": len(results)}
        (args.out / f"replies_{name}.json").write_text(json.dumps(results, indent=1))
        (args.out / "report.json").write_text(json.dumps(report, indent=2))
        print(name, report["models"][name], flush=True)

    model = load_base()
    record("base", model)
    old = PeftModel.from_pretrained(model, OLD_ADAPTER)
    record("pilot_adapter", old)
    del old, model
    if cuda:
        torch.cuda.empty_cache()

    model = load_base()
    model.config.use_cache = False
    model = get_peft_model(model, LoraConfig(task_type=TaskType.CAUSAL_LM, r=8, lora_alpha=16, lora_dropout=0.05, bias="none",
                                             target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]))

    class Deadline(TrainerCallback):
        def on_train_begin(self, *a, **k):
            self.start = time.time()

        def on_step_end(self, _args, state, control, **k):
            if time.time() - self.start > args.train_minutes * 60:
                control.should_training_stop = True
            # Keep a usable copy in case the job is cut off before it finishes.
            if state.global_step % 20 == 0:
                model.save_pretrained(args.out / "adapter", safe_serialization=True)

    trainer = Trainer(
        model=model,
        args=TrainingArguments(output_dir="/tmp/trainer", num_train_epochs=1, per_device_train_batch_size=2 if cuda else 1,
                               gradient_accumulation_steps=8 if cuda else 4, learning_rate=1e-4, warmup_steps=20, weight_decay=0.01,
                               fp16=cuda, use_cpu=not cuda, logging_steps=25, save_strategy="no", report_to="none", seed=SEED),
        train_dataset=train,
        data_collator=collate,
        callbacks=[Deadline()],
    )
    result = trainer.train()
    report["train"] = {**result.metrics, "steps": trainer.state.global_step, "epochs_completed": trainer.state.epoch}
    model.save_pretrained(args.out / "adapter", safe_serialization=True)
    tokenizer.save_pretrained(args.out / "adapter")
    print("adapter saved", flush=True)
    record("new_adapter", model)


if __name__ == "__main__":
    main()
