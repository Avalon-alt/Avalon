"""
Ingest raw .txt, .md, .py, and .jsonl files into uint32 binary shards + custom tokenizer.
Example:
  python scripts/prepare_dataset.py --input-dir ./corpus --out-dir ./data --vocab-size 32768 --val-ratio 0.05
"""
import argparse
import json
import os
import random
from pathlib import Path

from avalon_frontier.data import write_bin_shard
from avalon_frontier.tokenizer import AvalonTokenizer


def load_documents(input_dir: str) -> list[str]:
    docs = []
    for path in sorted(Path(input_dir).rglob("*")):
        if not path.is_file():
            continue
        if path.suffix in {".txt", ".md", ".py", ".js", ".ts", ".rs", ".cpp", ".json"}:
            txt = path.read_text(encoding="utf-8", errors="ignore").strip()
            if txt:
                docs.append(txt)
        elif path.suffix == ".jsonl":
            with open(path, "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    if not line.strip():
                        continue
                    obj = json.loads(line)
                    txt = obj.get("text") or f"{obj.get('prompt', '')}\n{obj.get('response', '')}"
                    if txt.strip():
                        docs.append(txt.strip())
    return docs


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input-dir", required=True)
    parser.add_argument("--out-dir", default="./data")
    parser.add_argument("--vocab-size", type=int, default=4096)
    parser.add_argument("--val-ratio", type=float, default=0.05)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    docs = load_documents(args.input_dir)
    if not docs:
        raise SystemExit(f"No readable corpus files found in {args.input_dir}")

    random.Random(args.seed).shuffle(docs)
    tok = AvalonTokenizer()
    sample_text = "\n".join(docs[:2000])[:2_000_000]
    tok.train(sample_text, target_vocab_size=args.vocab_size)

    os.makedirs(args.out_dir, exist_ok=True)
    tok_path = os.path.join(args.out_dir, "tokenizer.json")
    tok.save(tok_path)

    all_ids = []
    for d in docs:
        all_ids.append(tok.bos_id)
        all_ids.extend(tok.encode(d))
        all_ids.append(tok.eos_id)

    split = max(1, int(len(all_ids) * (1.0 - args.val_ratio)))
    train_n = write_bin_shard(all_ids[:split], os.path.join(args.out_dir, "train.bin"))
    val_n = write_bin_shard(all_ids[split:], os.path.join(args.out_dir, "val.bin"))
    print(f"Prepared {len(docs)} docs | vocab={tok.vocab_size} | train_tokens={train_n:,} | val_tokens={val_n:,}")


if __name__ == "__main__":
    main()

