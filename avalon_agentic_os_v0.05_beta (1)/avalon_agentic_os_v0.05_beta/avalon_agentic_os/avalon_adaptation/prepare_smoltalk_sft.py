"""Prepare a reproducible SFT sample from selected Apache-2.0 SmolTalk subsets.

Only two new Apache-2.0 subsets listed in the official dataset card are considered.
The summary subset is excluded after a factual hallucination. Rewrite is excluded
after a spot-check found unsupported added details. Two known misleading topics
are screened out. This remains a research sample, not fully reviewed ground truth.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
from pathlib import Path
from typing import Any

DATASET_ID = "HuggingFaceTB/smoltalk"
DATASET_CARD = "https://huggingface.co/datasets/HuggingFaceTB/smoltalk"
LICENSED_SUBSETS = ("smol-magpie-ultra", "smol-constraints")
KNOWN_ISSUE_MARKERS = {
    "smol-magpie-ultra": ("unrelated to the data itself",),
    "smol-constraints": ("quantum entanglement",),
}
SEED = 20261217


def normalize_messages(row: dict[str, Any]) -> list[dict[str, str]] | None:
    raw = row.get("messages") or row.get("conversations")
    if not isinstance(raw, list):
        return None
    messages: list[dict[str, str]] = []
    role_map = {"user": "user", "human": "user", "assistant": "assistant", "gpt": "assistant", "system": "system"}
    for item in raw:
        if not isinstance(item, dict):
            return None
        role = role_map.get(str(item.get("role", item.get("from", ""))).lower())
        content = item.get("content", item.get("value", item.get("text")))
        if role is None or not isinstance(content, str) or not content.strip():
            return None
        messages.append({"role": role, "content": content.strip()})
    if not messages or not any(m["role"] == "user" for m in messages) or not any(m["role"] == "assistant" for m in messages):
        return None
    return messages


def prepare(output: Path, per_subset: int, validation_fraction: float, seed: int) -> tuple[int, int]:
    from datasets import load_dataset

    rows: list[dict[str, Any]] = []
    for subset in LICENSED_SUBSETS:
        stream = load_dataset(DATASET_ID, subset, split="train", streaming=True)
        stream = stream.shuffle(seed=seed, buffer_size=max(1000, per_subset * 10))
        accepted = 0
        examined = 0
        for raw in stream:
            examined += 1
            messages = normalize_messages(raw)
            if messages is None:
                continue
            quality = raw.get("quality")
            if subset == "smol-magpie-ultra" and str(quality).lower() != "good":
                continue
            joined_text = "\n".join(message["content"].lower() for message in messages)
            if any(marker in joined_text for marker in KNOWN_ISSUE_MARKERS.get(subset, ())):
                continue
            rows.append({
                "messages": messages,
                "source_dataset": DATASET_ID,
                "source_subset": subset,
                "source_url": DATASET_CARD,
                "license": "Apache-2.0",
                "license_verified": True,
                "content_reviewed": False,
                "source_quality": quality,
                "source_reward_model_score": raw.get("reward_model_score"),
                "source_category": raw.get("category"),
                "source_difficulty": raw.get("difficulty"),
            })
            accepted += 1
            if accepted >= per_subset:
                break
        if accepted < per_subset:
            raise RuntimeError(f"Only obtained {accepted}/{per_subset} usable rows from {subset}; examined {examined}")
        print(f"[{subset}] selected {accepted} examples after {examined} rows", flush=True)

    random.Random(seed).shuffle(rows)
    validation_count = max(1, round(len(rows) * validation_fraction))
    for index, record in enumerate(rows):
        record["split"] = "validation" if index < validation_count else "train"
        record["sample_id"] = hashlib.sha256(
            (record["source_subset"] + "\0" + json.dumps(record["messages"], ensure_ascii=False, sort_keys=True)).encode("utf-8")
        ).hexdigest()[:16]

    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8") as f:
        for record in rows:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
    n_train = len(rows) - validation_count
    print(f"Wrote {len(rows)} records: train={n_train}, validation={validation_count}; {output}")
    print("content_reviewed=false. The source-filtered pilot still contains synthetic outputs; inspect before scaling.")
    return n_train, validation_count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("generated_training_data/ava_hybrid_sft/smoltalk_sample.jsonl"))
    parser.add_argument("--per-subset", type=int, default=160)
    parser.add_argument("--validation-fraction", type=float, default=0.1)
    parser.add_argument("--seed", type=int, default=SEED)
    args = parser.parse_args()
    if args.per_subset < 2 or not 0.05 <= args.validation_fraction < 0.5:
        parser.error("--per-subset must be >=2 and validation fraction must be in [0.05, 0.5)")
    prepare(args.output, args.per_subset, args.validation_fraction, args.seed)


if __name__ == "__main__":
    main()
