#!/usr/bin/env python3
"""Train a tiny, experimental Ava 0.05 character-level GRU from local JSONL.

This is a teaching/prototyping baseline, NOT a general-purpose model. It starts
from random weights, makes no network/API calls, and only learns next-character
continuations from Q&A pairs. It does not load a pretrained model.

Example:
  python scripts/train_ava05_tiny.py
  python scripts/train_ava05_tiny.py --data /kaggle/input/ava/avalon_training_seed.jsonl /kaggle/input/ava/avalon_training_shard_0.jsonl
"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path
from typing import Any

import torch
from torch import nn
from torch.nn.utils.rnn import pad_sequence
from torch.utils.data import DataLoader, Dataset

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA = [
    ROOT / "data/training/avalon_training_seed.jsonl",
    ROOT / "data/training/avalon_training_shard_0.jsonl",
]
DEFAULT_OUT = Path("outputs/ava05-tiny-char-gru.pt")
PAD, BOS, EOS = 0, 1, 2
EXCLUDE_NOTE_TERMS = ("invented", "placeholder", "test output")


def load_pairs(paths: list[Path]) -> list[tuple[str, str]]:
    """Load distinct Q&A pairs, excluding seed rows marked as placeholder output."""
    pairs: list[tuple[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for path in paths:
        if not path.is_file():
            raise FileNotFoundError(f"Training source does not exist: {path}")
        for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Invalid JSON at {path}:{line_no}: {exc}") from exc
            note = str(row.get("note", "")).casefold()
            if any(term in note for term in EXCLUDE_NOTE_TERMS):
                continue
            messages = row.get("messages", [])
            users = [m.get("content") for m in messages if m.get("role") == "user" and isinstance(m.get("content"), str)]
            answers = [m.get("content") for m in messages if m.get("role") == "assistant" and isinstance(m.get("content"), str)]
            if not users or not answers or not users[-1].strip() or not answers[-1].strip():
                continue
            pair = (users[-1].strip(), answers[-1].strip())
            key = (" ".join(pair[0].casefold().split()), " ".join(pair[1].casefold().split()))
            if key not in seen:
                seen.add(key)
                pairs.append(pair)
    if len(pairs) < 2:
        raise ValueError(f"Need at least two usable, distinct Q&A pairs; found {len(pairs)}")
    return pairs


def build_vocab(pairs: list[tuple[str, str]]) -> dict[str, int]:
    chars = sorted({char for question, answer in pairs for char in question + answer + "\n"})
    return {char: index + 3 for index, char in enumerate(chars)}


class QADataset(Dataset[tuple[torch.Tensor, torch.Tensor, torch.Tensor]]):
    def __init__(self, pairs: list[tuple[str, str]], vocab: dict[str, int], max_chars: int):
        self.items: list[tuple[torch.Tensor, torch.Tensor, torch.Tensor]] = []
        for question, answer in pairs:
            prefix = f"Question: {question}\nAnswer:"
            # Keep the answer intact where possible; if it alone exceeds the cap,
            # preserve its leading characters and mark the truncated sequence EOS.
            room_for_answer = max(1, max_chars - len(prefix) - 2)
            answer = answer[:room_for_answer]
            room_for_prefix = max(1, max_chars - len(answer) - 2)
            prefix = prefix[-room_for_prefix:]
            chars = [BOS, *(vocab[c] for c in prefix), *(vocab[c] for c in answer), EOS]
            answer_start = 1 + len(prefix)
            full = torch.tensor(chars, dtype=torch.long)
            inputs, targets = full[:-1], full[1:]
            # Only answer characters and EOS contribute to loss; the prompt is context.
            loss_mask = torch.zeros_like(targets, dtype=torch.bool)
            loss_mask[max(0, answer_start - 1):] = True
            self.items.append((inputs, targets, loss_mask))

    def __len__(self) -> int:
        return len(self.items)

    def __getitem__(self, index: int) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        return self.items[index]


def collate(batch: list[tuple[torch.Tensor, torch.Tensor, torch.Tensor]]) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
    inputs, targets, masks = zip(*batch)
    lengths = torch.tensor([len(item) for item in inputs], dtype=torch.long)
    x = pad_sequence(inputs, batch_first=True, padding_value=PAD)
    y = pad_sequence(targets, batch_first=True, padding_value=PAD)
    mask = pad_sequence(masks, batch_first=True, padding_value=False)
    return x, y, mask, lengths


class TinyCharGRU(nn.Module):
    def __init__(self, vocab_size: int, embedding_dim: int, hidden_dim: int):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, embedding_dim, padding_idx=PAD)
        self.gru = nn.GRU(embedding_dim, hidden_dim, batch_first=True)
        self.output = nn.Linear(hidden_dim, vocab_size)

    def forward(self, tokens: torch.Tensor) -> torch.Tensor:
        encoded = self.embedding(tokens)
        states, _ = self.gru(encoded)
        return self.output(states)


def mean_loss(model: nn.Module, loader: DataLoader, device: torch.device, criterion: nn.Module) -> float:
    model.eval()
    total_loss = 0.0
    total_chars = 0
    with torch.no_grad():
        for inputs, targets, masks, _lengths in loader:
            inputs, targets, masks = inputs.to(device), targets.to(device), masks.to(device)
            logits = model(inputs)
            losses = criterion(logits.reshape(-1, logits.size(-1)), targets.reshape(-1)).reshape_as(targets)
            total_loss += losses[masks].sum().item()
            total_chars += masks.sum().item()
    return total_loss / max(total_chars, 1)


def train_epoch(model: nn.Module, loader: DataLoader, device: torch.device, criterion: nn.Module, optimizer: torch.optim.Optimizer) -> float:
    model.train()
    total_loss = 0.0
    total_chars = 0
    for inputs, targets, masks, _lengths in loader:
        inputs, targets, masks = inputs.to(device), targets.to(device), masks.to(device)
        optimizer.zero_grad(set_to_none=True)
        logits = model(inputs)
        losses = criterion(logits.reshape(-1, logits.size(-1)), targets.reshape(-1)).reshape_as(targets)
        loss = losses[masks].mean()
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
        optimizer.step()
        count = int(masks.sum().item())
        total_loss += loss.item() * count
        total_chars += count
    return total_loss / max(total_chars, 1)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, nargs="+", default=DEFAULT_DATA, help="One or more local JSONL sources; no download is performed")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="Checkpoint output path")
    parser.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--embedding-dim", type=int, default=48)
    parser.add_argument("--hidden-dim", type=int, default=96)
    parser.add_argument("--max-chars", type=int, default=1024)
    parser.add_argument("--val-fraction", type=float, default=0.1)
    parser.add_argument("--seed", type=int, default=17)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.epochs < 1 or args.batch_size < 1 or args.max_chars < 32:
        raise SystemExit("epochs/batch-size must be positive and max-chars must be at least 32")
    if not 0.0 <= args.val_fraction < 0.5:
        raise SystemExit("val-fraction must be in [0, 0.5)")
    if args.device == "cuda" and not torch.cuda.is_available():
        raise SystemExit("CUDA requested but torch.cuda.is_available() is false")
    device_name = "cuda" if args.device == "cuda" or (args.device == "auto" and torch.cuda.is_available()) else "cpu"
    device = torch.device(device_name)

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)
    pairs = load_pairs(args.data)
    vocab = build_vocab(pairs)
    order = list(range(len(pairs)))
    random.Random(args.seed).shuffle(order)
    val_count = max(1, round(len(order) * args.val_fraction)) if args.val_fraction else 0
    val_ids, train_ids = order[:val_count], order[val_count:]
    if not train_ids:
        raise SystemExit("No training examples remain after validation split")
    full_dataset = QADataset(pairs, vocab, args.max_chars)
    train_set = torch.utils.data.Subset(full_dataset, train_ids)
    val_set = torch.utils.data.Subset(full_dataset, val_ids)
    generator = torch.Generator().manual_seed(args.seed)
    train_loader = DataLoader(train_set, batch_size=args.batch_size, shuffle=True, collate_fn=collate, generator=generator)
    val_loader = DataLoader(val_set, batch_size=args.batch_size, shuffle=False, collate_fn=collate) if val_ids else None

    model = TinyCharGRU(len(vocab) + 3, args.embedding_dim, args.hidden_dim).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.002, weight_decay=0.01)
    criterion = nn.CrossEntropyLoss(reduction="none", ignore_index=PAD)
    print(f"Ava 0.05 tiny char-GRU | examples={len(pairs)} train={len(train_ids)} val={len(val_ids)} vocab={len(vocab)+3} device={device}")
    if device.type == "cuda":
        print(f"CUDA device: {torch.cuda.get_device_name(0)}")
    for epoch in range(1, args.epochs + 1):
        train_loss = train_epoch(model, train_loader, device, criterion, optimizer)
        val_loss: float | None = mean_loss(model, val_loader, device, criterion) if val_loader else None
        suffix = f" val_char_loss={val_loss:.4f}" if val_loss is not None else ""
        print(f"epoch {epoch:02d}/{args.epochs} train_char_loss={train_loss:.4f}{suffix}")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    checkpoint: dict[str, Any] = {
        "name": "Ava 0.05 tiny char-GRU experimental baseline",
        "architecture": "character-level conditional GRU language model trained from random initialization",
        "provider_free": True,
        "training_data": [str(path) for path in args.data],
        "examples": len(pairs),
        "train_examples": len(train_ids),
        "validation_examples": len(val_ids),
        "vocab": vocab,
        "special_tokens": {"pad": PAD, "bos": BOS, "eos": EOS},
        "config": {"embedding_dim": args.embedding_dim, "hidden_dim": args.hidden_dim, "max_chars": args.max_chars, "seed": args.seed},
        "state_dict": {key: value.detach().cpu() for key, value in model.state_dict().items()},
        "limitations": "Tiny character-level baseline; no pretrained knowledge, no general-purpose reasoning, and no factuality guarantee.",
    }
    torch.save(checkpoint, args.out)
    print(f"Saved experimental checkpoint: {args.out}")
    print("This checkpoint is not Ava production inference and should not replace the TF-IDF retrieval system without evaluation.")


if __name__ == "__main__":
    main()
