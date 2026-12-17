from dataclasses import asdict, dataclass


@dataclass
class ModelConfig:
    name: str = "beta"
    vocab_size: int = 1024
    dim: int = 256
    n_layers: int = 4
    n_dense_layers: int = 1       # First N layers use dense SwiGLU; remaining use Sparse MoE
    n_heads: int = 4
    max_seq_len: int = 512

    # Multi-Head Latent Attention (MLA) dimensions
    q_lora_rank: int = 64         # 0 disables Q low-rank compression
    kv_lora_rank: int = 64        # Compressed KV latent size (slashing KV cache VRAM)
    qk_nope_head_dim: int = 48    # Non-positional Q/K head dim
    qk_rope_head_dim: int = 16    # Decoupled RoPE Q/K head dim (must be even)
    v_head_dim: int = 64          # Value head dim

    # Fine-Grained Sparse Mixture-of-Experts (MoE) dimensions
    n_routed_experts: int = 8
    n_shared_experts: int = 1
    n_experts_per_tok: int = 2
    dense_inter_dim: int = 640
    moe_inter_dim: int = 256
    router_bias_update_rate: float = 1e-3
    router_z_loss_coef: float = 1e-4

    # Regularization / Embeddings / Positions
    norm_eps: float = 1e-6
    rope_theta: float = 10000.0
    dropout: float = 0.0
    tie_word_embeddings: bool = False
    use_qk_norm: bool = True
    grad_checkpointing: bool = False

    def __post_init__(self):
        assert self.qk_rope_head_dim % 2 == 0, "qk_rope_head_dim must be even for RoPE"
        assert self.n_experts_per_tok <= self.n_routed_experts, "top-k cannot exceed routed experts"
        assert self.n_dense_layers <= self.n_layers, "n_dense_layers cannot exceed n_layers"

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict) -> "ModelConfig":
        return cls(**data)

    def kv_cache_bytes_per_token(self, dtype_bytes: int = 2) -> dict:
        """Compare MLA compressed cache vs equivalent standard Multi-Head Attention (MHA)."""
        mla_elements = self.n_layers * (self.kv_lora_rank + self.qk_rope_head_dim)
        # Standard MHA stores full K and V per head:
        mha_k_dim = self.qk_nope_head_dim + self.qk_rope_head_dim
        mha_full_elements = self.n_layers * self.n_heads * (mha_k_dim + self.v_head_dim)
        reduction = 1.0 - (mla_elements / max(1, mha_full_elements))
        return {
            "mla_bytes_per_tok": mla_elements * dtype_bytes,
            "mha_bytes_per_tok": mha_full_elements * dtype_bytes,
            "cache_savings_pct": round(reduction * 100.0, 1),
        }


PRESETS: dict[str, ModelConfig] = {
    # Instant CPU / single-GPU beta verification config
    "beta": ModelConfig(
        name="beta",
        vocab_size=1024,
        dim=256,
        n_layers=4,
        n_dense_layers=1,
        n_heads=4,
        max_seq_len=512,
        q_lora_rank=64,
        kv_lora_rank=64,
        qk_nope_head_dim=48,
        qk_rope_head_dim=16,
        v_head_dim=64,
        n_routed_experts=8,
        n_shared_experts=1,
        n_experts_per_tok=2,
        dense_inter_dim=640,
        moe_inter_dim=256,
    ),
    # Real beta training on 1x RTX 5090 (32 GB) or 1x A6000 (48 GB) (~687M total / ~224M active params)
    "workstation_1b": ModelConfig(
        name="workstation_1b",
        vocab_size=32768,
        dim=1024,
        n_layers=16,
        n_dense_layers=2,
        n_heads=16,
        max_seq_len=4096,
        q_lora_rank=256,
        kv_lora_rank=256,
        qk_nope_head_dim=64,
        qk_rope_head_dim=32,
        v_head_dim=64,
        n_routed_experts=16,
        n_shared_experts=1,
        n_experts_per_tok=2,
        dense_inter_dim=2816,
        moe_inter_dim=768,
        rope_theta=50000.0,
        grad_checkpointing=True,
    ),
    # Single 8x H200 or 8x B200 HGX node (~15.5B total / ~2.46B active params)
    "node_16b": ModelConfig(
        name="node_16b",
        vocab_size=65536,
        dim=2048,
        n_layers=28,
        n_dense_layers=2,
        n_heads=16,
        max_seq_len=8192,
        q_lora_rank=512,
        kv_lora_rank=512,
        qk_nope_head_dim=128,
        qk_rope_head_dim=64,
        v_head_dim=128,
        n_routed_experts=64,
        n_shared_experts=2,
        n_experts_per_tok=6,
        dense_inter_dim=8192,
        moe_inter_dim=1408,
        rope_theta=100000.0,
        grad_checkpointing=True,
    ),
    # Multi-node data-center blueprint (~671B total / ~37.6B active params; DeepSeek-V3-class topology, requires FSDP2/EP)
    "cluster_frontier_ref": ModelConfig(
        name="cluster_frontier_ref",
        vocab_size=129280,
        dim=7168,
        n_layers=61,
        n_dense_layers=3,
        n_heads=128,
        max_seq_len=16384,
        q_lora_rank=1536,
        kv_lora_rank=512,
        qk_nope_head_dim=128,
        qk_rope_head_dim=64,
        v_head_dim=128,
        n_routed_experts=256,
        n_shared_experts=1,
        n_experts_per_tok=8,
        dense_inter_dim=18432,
        moe_inter_dim=2048,
        rope_theta=500000.0,
        grad_checkpointing=True,
    ),
}


def get_preset(name: str) -> ModelConfig:
    if name not in PRESETS:
        raise ValueError(f"Unknown preset '{name}'. Available: {list(PRESETS.keys())}")
    return ModelConfig.from_dict(PRESETS[name].to_dict())

