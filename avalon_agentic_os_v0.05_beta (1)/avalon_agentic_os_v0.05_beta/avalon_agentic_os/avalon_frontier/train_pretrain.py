"""
Distributed Multi-GPU Pretraining Pipeline for Avalon Frontier (Sparse MoE + MLA + MuonAdamW).

Single GPU / CPU beta smoke test:
  python -m avalon_frontier.train_pretrain --preset beta --train-bin data/train.bin --val-bin data/val.bin --steps 100

Multi-GPU single node (e.g. 8x H200 / 8x B200):
  torchrun --nproc_per_node=8 -m avalon_frontier.train_pretrain --preset node_16b --train-bin data/train.bin --val-bin data/val.bin --steps 50000
"""
import argparse
import math
import os
import random
import time

import torch
import torch.distributed as dist
from torch.nn.parallel import DistributedDataParallel as DDP

from .configs import ModelConfig, get_preset
from .data import MemmapShardDataset
from .model import AvalonFrontierModel
from .muon import MuonAdamW


def cosine_lr_multiplier(step: int, total_steps: int, warmup_steps: int, min_ratio: float = 0.1) -> float:
    if step < warmup_steps:
        return (step + 1) / max(1, warmup_steps)
    progress = (step - warmup_steps) / max(1, total_steps - warmup_steps)
    progress = min(max(progress, 0.0), 1.0)
    return min_ratio + 0.5 * (1.0 - min_ratio) * (1.0 + math.cos(math.pi * progress))


def setup_distributed() -> tuple[bool, int, int, int, torch.device]:
    if "RANK" in os.environ and "WORLD_SIZE" in os.environ:
        rank = int(os.environ["RANK"])
        world_size = int(os.environ["WORLD_SIZE"])
        local_rank = int(os.environ.get("LOCAL_RANK", 0))
        backend = "nccl" if torch.cuda.is_available() else "gloo"
        dist.init_process_group(backend=backend)
        if torch.cuda.is_available():
            torch.cuda.set_device(local_rank)
            device = torch.device(f"cuda:{local_rank}")
        else:
            device = torch.device("cpu")
        return True, rank, local_rank, world_size, device
    device = torch.device("cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu")
    return False, 0, 0, 1, device


def save_checkpoint(path: str, model: AvalonFrontierModel, optimizer: MuonAdamW, step: int, best_val: float, cfg: ModelConfig) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp_path = path + ".tmp"
    torch.save({
        "config": cfg.to_dict(),
        "step": step,
        "best_val": best_val,
        "model_state": model.state_dict(),
        "optimizer_state": optimizer.state_dict(),
        "rng_cpu": torch.get_rng_state(),
        "rng_py": random.getstate(),
    }, tmp_path)
    os.replace(tmp_path, path)


@torch.no_grad()
def evaluate(model: AvalonFrontierModel, val_ds: MemmapShardDataset, batch_size: int, eval_iters: int, device: torch.device, amp_dtype) -> float:
    model.eval()
    losses = []
    for _ in range(eval_iters):
        x, y = val_ds.sample_batch(batch_size, device)
        with torch.autocast(device_type=device.type, dtype=amp_dtype, enabled=(device.type == "cuda")):
            out = model(x, labels=y)
        losses.append(float(out["loss"].item()))
    model.train()
    return sum(losses) / max(1, len(losses))


def main():
    parser = argparse.ArgumentParser(description="Avalon Frontier Pretraining")
    parser.add_argument("--preset", default="beta")
    parser.add_argument("--train-bin", required=True)
    parser.add_argument("--val-bin", default="")
    parser.add_argument("--out-dir", default="./checkpoints")
    parser.add_argument("--resume", default="")
    parser.add_argument("--vocab-size", type=int, default=0, help="Override preset vocab size")
    parser.add_argument("--seq-len", type=int, default=0, help="Override preset max_seq_len")
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--grad-accum", type=int, default=4)
    parser.add_argument("--steps", type=int, default=100)
    parser.add_argument("--warmup-steps", type=int, default=10)
    parser.add_argument("--muon-lr", type=float, default=0.02)
    parser.add_argument("--adam-lr", type=float, default=3e-4)
    parser.add_argument("--weight-decay", type=float, default=0.01)
    parser.add_argument("--log-every", type=int, default=10)
    parser.add_argument("--eval-every", type=int, default=50)
    args = parser.parse_args()

    is_ddp, rank, local_rank, world_size, device = setup_distributed()
    is_main = (rank == 0)

    cfg = get_preset(args.preset)
    if args.vocab_size > 0:
        cfg.vocab_size = args.vocab_size
    if args.seq_len > 0:
        cfg.max_seq_len = args.seq_len

    amp_dtype = torch.bfloat16 if (device.type == "cuda" and torch.cuda.is_bf16_supported()) else torch.float16
    raw_model = AvalonFrontierModel(cfg).to(device)
    optimizer = MuonAdamW(raw_model, muon_lr=args.muon_lr, adam_lr=args.adam_lr, weight_decay=args.weight_decay)

    start_step = 0
    best_val = float("inf")
    if args.resume and os.path.exists(args.resume):
        ckpt = torch.load(args.resume, map_location=device, weights_only=False)
        raw_model.load_state_dict(ckpt["model_state"])
        optimizer.load_state_dict(ckpt["optimizer_state"])
        start_step = int(ckpt["step"])
        best_val = float(ckpt.get("best_val", float("inf")))
        if is_main:
            print(f"[Resume] Loaded step {start_step} from {args.resume}")

    model = DDP(raw_model, device_ids=[local_rank] if device.type == "cuda" else None) if is_ddp else raw_model
    train_ds = MemmapShardDataset(args.train_bin, cfg.max_seq_len, rank=rank, world_size=world_size)
    val_ds = MemmapShardDataset(args.val_bin, cfg.max_seq_len, seed=99, rank=rank, world_size=world_size) if args.val_bin and os.path.exists(args.val_bin) else None

    if is_main:
        info = raw_model.parameter_breakdown()
        print(f"[Avalon Pretrain] preset={cfg.name} | device={device} | world={world_size} | total={info['total_params']:,} | active={info['active_params']:,} | MLA cache savings={info['kv_cache']['cache_savings_pct']}%")

    model.train()
    t0 = time.time()
    tokens_per_step = args.batch_size * args.grad_accum * cfg.max_seq_len * world_size

    for step in range(start_step + 1, args.steps + 1):
        mult = cosine_lr_multiplier(step - 1, args.steps, args.warmup_steps)
        for g in optimizer.param_groups:
            base = args.muon_lr if g["kind"] == "muon" else args.adam_lr
            g["lr"] = base * mult

        optimizer.zero_grad(set_to_none=True)
        step_loss = 0.0
        for _ in range(args.grad_accum):
            x, y = train_ds.sample_batch(args.batch_size, device)
            with torch.autocast(device_type=device.type, dtype=amp_dtype, enabled=(device.type == "cuda")):
                out = model(x, labels=y)
                loss = out["loss"] / args.grad_accum
            loss.backward()
            step_loss += float(loss.item())

        grad_norm = torch.nn.utils.clip_grad_norm_(raw_model.parameters(), 1.0)
        optimizer.step()

        if is_main and (step % args.log_every == 0 or step == 1 or step == args.steps):
            dt = max(1e-6, time.time() - t0)
            tps = (tokens_per_step * args.log_every) / dt if step > 1 else tokens_per_step / dt
            print(f"step {step:6d}/{args.steps} | loss={step_loss:.4f} | gnorm={float(grad_norm):.2f} | lr_mult={mult:.3f} | tok/s={tps:,.0f}")
            t0 = time.time()

        if is_main and (step % args.eval_every == 0 or step == args.steps):
            if val_ds is not None:
                val_loss = evaluate(raw_model, val_ds, args.batch_size, 4, device, amp_dtype)
                print(f"  [Eval] val_loss={val_loss:.4f} (best={best_val:.4f})")
                if val_loss < best_val:
                    best_val = val_loss
                    save_checkpoint(os.path.join(args.out_dir, "best.pt"), raw_model, optimizer, step, best_val, cfg)
            save_checkpoint(os.path.join(args.out_dir, "latest.pt"), raw_model, optimizer, step, best_val, cfg)

    if is_ddp:
        dist.destroy_process_group()


if __name__ == "__main__":
    main()

