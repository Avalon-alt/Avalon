#!/usr/bin/env python3
"""Compare the Qwen3 base model with and without the Avalon LoRA adapter, offline.

  python3 scripts/eval/eval_adapter.py --base /path/to/qwen3-0.6b-base [--limit 20]

Needs torch, transformers and peft. Never downloads anything. Prompts that also
appear in the training data are dropped. Scoring is a lenient "gold appears in
the reply" check, so read the saved replies before trusting the numbers.
Not comparable with `pnpm eval:ava`, which uses stricter scoring.
"""
import argparse
import hashlib
import json
import os
import re
import time
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"
ROOT = Path(__file__).resolve().parents[2]
ADAPTER = ROOT / "avalon05_adapter_pilot_bundle/avalon05_adapter_pilot/checkpoints/ava_hybrid_qwen3_06b_pilot/adapter"


def norm(text):
    return " ".join(str(text).casefold().split())


def load_items():
    seen = set()
    for path in (ROOT / "data/training").glob("*.jsonl"):
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                seen.update(norm(m["content"]) for m in json.loads(line).get("messages", []) if m.get("role") == "user" and m.get("content"))
    items = []
    for name in ("heldout", "robustness", "fresh"):
        for line in (ROOT / f"data/eval/{name}.jsonl").read_text(encoding="utf-8").splitlines():
            if line.strip():
                row = json.loads(line)
                if row.get("gold") and norm(row["prompt"]) not in seen:
                    items.append(row)
    return items


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--base", required=True, type=Path)
    args.add_argument("--limit", type=int, default=0)
    args.add_argument("--out", default="adapter_eval.json")
    args = args.parse_args()

    import torch
    from peft import PeftModel
    from transformers import AutoModelForCausalLM, AutoTokenizer

    manifest = json.loads((ADAPTER / "avalon_adaptation_manifest.json").read_text())
    digest = hashlib.sha256()
    with (args.base / "model.safetensors").open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    if digest.hexdigest() != manifest["base_weights_sha256"]:
        raise SystemExit("Base weights do not match the adapter's recorded SHA-256.")

    items = load_items()
    if args.limit:
        items = items[:: max(1, len(items) // args.limit)][: args.limit]
    device = "cuda" if torch.cuda.is_available() else "cpu"
    tokenizer = AutoTokenizer.from_pretrained(ADAPTER, local_files_only=True)
    base = AutoModelForCausalLM.from_pretrained(args.base, local_files_only=True).to(device).eval()

    def run(model):
        results, started = [], time.time()
        for item in items:
            text = tokenizer.apply_chat_template([{"role": "user", "content": item["prompt"]}], tokenize=False, add_generation_prompt=True, enable_thinking=False)
            inputs = tokenizer(text, return_tensors="pt", add_special_tokens=False).to(device)
            with torch.no_grad():
                output = model.generate(**inputs, max_new_tokens=128, do_sample=False, eos_token_id=[tokenizer.convert_tokens_to_ids("<|im_end|>"), tokenizer.eos_token_id])
            reply = tokenizer.decode(output[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True)
            found = re.search(rf"(?<![\w.]){re.escape(norm(item['gold']))}(?!\w|\.\d)", norm(reply))
            results.append({"id": item["id"], "ok": bool(found), "reply": reply})
        return {"passed": sum(r["ok"] for r in results), "total": len(results), "seconds": round(time.time() - started), "results": results}

    report = {"device": device, "base": run(base)}
    report["adapter"] = run(PeftModel.from_pretrained(base, ADAPTER).eval())
    Path(args.out).write_text(json.dumps(report, indent=2))
    for name in ("base", "adapter"):
        r = report[name]
        print(f"{name}: {r['passed']}/{r['total']} in {r['seconds']}s on {device}")


if __name__ == "__main__":
    main()
