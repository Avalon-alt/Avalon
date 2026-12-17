"""Memory-mapped uint32 binary shard streaming for large-scale pretraining."""
import os
import numpy as np
import torch


class MemmapShardDataset:
    """Streams packed token sequences from uint32 .bin shards with zero RAM bloat."""

    def __init__(self, shard_path: str, seq_len: int, seed: int = 42, rank: int = 0, world_size: int = 1):
        if not os.path.exists(shard_path):
            raise FileNotFoundError(f"Missing binary shard: {shard_path}")
        self.data = np.memmap(shard_path, dtype=np.uint32, mode="r")
        if len(self.data) <= seq_len + 1:
            raise ValueError(f"Shard too small ({len(self.data)} tokens) for seq_len={seq_len}")
        self.seq_len = seq_len
        self.rng = np.random.default_rng(seed + rank * 1009)
        self.world_size = world_size
        self.rank = rank

    def __len__(self) -> int:
        return len(self.data)

    def sample_batch(self, batch_size: int, device: torch.device) -> tuple[torch.Tensor, torch.Tensor]:
        max_start = len(self.data) - self.seq_len - 1
        starts = self.rng.integers(0, max_start, size=batch_size)
        x = np.stack([self.data[s : s + self.seq_len] for s in starts]).astype(np.int64)
        y = np.stack([self.data[s + 1 : s + self.seq_len + 1] for s in starts]).astype(np.int64)
        xt = torch.from_numpy(x).to(device, non_blocking=(device.type == "cuda"))
        yt = torch.from_numpy(y).to(device, non_blocking=(device.type == "cuda"))
        return xt, yt


def write_bin_shard(token_ids: list[int], out_path: str) -> int:
    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    arr = np.asarray(token_ids, dtype=np.uint32)
    arr.tofile(out_path)
    return int(arr.size)

