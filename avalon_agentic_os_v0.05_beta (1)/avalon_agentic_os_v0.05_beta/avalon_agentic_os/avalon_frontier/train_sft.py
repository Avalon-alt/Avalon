"""
Supervised Fine-Tuning (SFT) with strict prompt masking.
Only trains on assistant <think>...</think>, tool calls, and final answer tokens.
Expects JSONL records: {"prompt": "...", "response": "..."}
"""
import argparse
import json
import os

import torch

from .configs import ModelConfig
from .model import AvalonFrontierModel
from .muon import MuonAdamW
from .tokenizer import AvalonTokenizer


def encode_sft_example(tok: AvalonTokenizer, prompt: str, response: str, max_seq_len: int) -> tuple[list[int], list[int]]:
    prefix = tok.encode(f"<|bos|><|user|>{prompt.strip()}<|assistant|>")
    target = tok.encode(f"{response.strip()}<|eos|>")
    ids = (prefix + target)[:max_seq_len]
    # Shift by 1 for next-token prediction; mask all prompt tokens with -100
    x = ids[:-1]
    y = ids[1:]
    masked_prefix_len = max(0, len(prefix) - 1)
    y = [-100 if i < masked_prefix_len else t for i, t in enumerate(y)]
    return x, y


def pad_batch(samples: list[tuple[list[int], list[int]]], pad_id: int, device: torch.device) -> tuple[torch.Tensor, torch.Tensor]:
    max_len = max(len(x) for x, _ in samples)
    xs, ys = [], []
    for x, y in samples:
        pad = max_len - len(x)
        xs.append(x + [pad_id] * pad)
        ys.append(y + [-100] * pad)
    return torch.tensor(xs, dtype=torch.long, device=device), torch.tensor(ys, dtype=torch.long, device=device)


def main():
    parser = argparse.ArgumentParser(description="Avalon Frontier SFT Trainer")
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--tokenizer", required=True)
    parser.add_argument("--data-jsonl", required=True)
    parser.add_argument("--out-ckpt", default="./checkpoints/sft_latest.pt")
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--muon-lr", type=float, default=5e-3)
    parser.add_argument("--adam-lr", type=float, default=1e-4)
    args = parser.parse_args()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    tok = AvalonTokenizer.load(args.tokenizer)
    ckpt = torch.load(args.checkpoint, map_location=device, weights_only=False)
    cfg = ModelConfig.from_dict(ckpt["config"])
    model = AvalonFrontierModel(cfg).to(device)
    model.load_state_dict(ckpt["model_state"])

    examples = []
    with open(args.data_jsonl, "r", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                obj = json.loads(line)
                ex = encode_sft_example(tok, obj["prompt"], obj["response"], cfg.max_seq_len)
                if len(ex[0]) >= 2 and any(t != -100 for t in ex[1]):
                    examples.append(ex)

    optimizer = MuonAdamW(model, muon_lr=args.muon_lr, adam_lr=args.adam_lr)
    model.train()
    for epoch in range(1, args.epochs + 1):
        epoch_loss = 0.0
        epoch_steps = 0
        for i in range(0, len(examples), args.batch_size):
            batch = examples[i : i + args.batch_size]
            x, y = pad_batch(batch, tok.pad_id, device)
            optimizer.zero_grad(set_to_none=True)
            out = model(x, labels=y)
            epoch_loss += float(out["loss"].detach().item())
            epoch_steps += 1
            out["loss"].backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
        mean_loss = epoch_loss / max(1, epoch_steps)
        print(f"[SFT] Epoch {epoch}/{args.epochs} complete ({len(examples)} examples; mean_loss={mean_loss:.4f})")

    os.makedirs(os.path.dirname(args.out_ckpt) or ".", exist_ok=True)
    torch.save({"config": cfg.to_dict(), "model_state": model.state_dict()}, args.out_ckpt)
    print(f"[SFT] Saved checkpoint -> {args.out_ckpt}")


if __name__ == "__main__":
    main()
