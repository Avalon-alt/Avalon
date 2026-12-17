import math
from typing import Optional

import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.checkpoint import checkpoint

from .configs import ModelConfig


class RMSNorm(nn.Module):
    def __init__(self, dim: int, eps: float = 1e-6):
        super().__init__()
        self.eps = eps
        self.weight = nn.Parameter(torch.ones(dim))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        out = x.float() * torch.rsqrt(x.float().pow(2).mean(-1, keepdim=True) + self.eps)
        return (out * self.weight.float()).type_as(x)


def build_rope_cache(seq_len: int, rope_dim: int, theta: float = 10000.0, device=None) -> tuple[torch.Tensor, torch.Tensor]:
    inv_freq = 1.0 / (theta ** (torch.arange(0, rope_dim, 2, dtype=torch.float32, device=device) / rope_dim))
    pos = torch.arange(seq_len, dtype=torch.float32, device=device)
    freqs = torch.outer(pos, inv_freq)
    return freqs.cos(), freqs.sin()


def apply_rope(x: torch.Tensor, cos: torch.Tensor, sin: torch.Tensor) -> torch.Tensor:
    """Applies rotary embedding to tensor of shape (B, H, T, rope_dim)."""
    half = x.size(-1) // 2
    x1, x2 = x[..., :half], x[..., half:]
    c = cos.unsqueeze(0).unsqueeze(0).to(x.dtype)
    s = sin.unsqueeze(0).unsqueeze(0).to(x.dtype)
    return torch.cat([x1 * c - x2 * s, x1 * s + x2 * c], dim=-1)


class MultiHeadLatentAttention(nn.Module):
    """
    Multi-Head Latent Attention (MLA) with decoupled RoPE & low-rank KV compression.
    During cached inference, only the compact latent vector c_kv (kv_lora_rank)
    and decoupled k_rope (qk_rope_head_dim) are stored per token instead of full K/V heads.
    """

    def __init__(self, cfg: ModelConfig):
        super().__init__()
        self.n_heads = cfg.n_heads
        self.qk_nope_head_dim = cfg.qk_nope_head_dim
        self.qk_rope_head_dim = cfg.qk_rope_head_dim
        self.qk_head_dim = cfg.qk_nope_head_dim + cfg.qk_rope_head_dim
        self.v_head_dim = cfg.v_head_dim
        self.kv_lora_rank = cfg.kv_lora_rank
        self.q_lora_rank = cfg.q_lora_rank
        self.dropout = cfg.dropout
        self.scale = 1.0 / math.sqrt(self.qk_head_dim)

        # Query path (optional low-rank bottleneck)
        if cfg.q_lora_rank > 0:
            self.q_a_proj = nn.Linear(cfg.dim, cfg.q_lora_rank, bias=False)
            self.q_a_norm = RMSNorm(cfg.q_lora_rank, cfg.norm_eps)
            self.q_b_proj = nn.Linear(cfg.q_lora_rank, cfg.n_heads * self.qk_head_dim, bias=False)
        else:
            self.q_proj = nn.Linear(cfg.dim, cfg.n_heads * self.qk_head_dim, bias=False)

        # Key/Value joint latent compression + decoupled RoPE key branch
        self.kv_a_proj = nn.Linear(cfg.dim, cfg.kv_lora_rank + cfg.qk_rope_head_dim, bias=False)
        self.kv_a_norm = RMSNorm(cfg.kv_lora_rank, cfg.norm_eps)
        self.kv_b_proj = nn.Linear(cfg.kv_lora_rank, cfg.n_heads * (cfg.qk_nope_head_dim + cfg.v_head_dim), bias=False)

        # Optional QK-Norm stabilizes deep / high-LR training
        self.use_qk_norm = cfg.use_qk_norm
        if self.use_qk_norm:
            self.q_norm = RMSNorm(self.qk_head_dim, cfg.norm_eps)
            self.k_norm = RMSNorm(self.qk_head_dim, cfg.norm_eps)

        self.o_proj = nn.Linear(cfg.n_heads * cfg.v_head_dim, cfg.dim, bias=False)
        self.resid_drop = nn.Dropout(cfg.dropout)

    def forward(
        self,
        x: torch.Tensor,
        cos: torch.Tensor,
        sin: torch.Tensor,
        kv_cache: Optional[tuple[torch.Tensor, torch.Tensor]] = None,
    ) -> tuple[torch.Tensor, tuple[torch.Tensor, torch.Tensor]]:
        bsz, seq_len, _ = x.shape

        # 1. Project queries and split into non-RoPE and RoPE subspaces
        if self.q_lora_rank > 0:
            q = self.q_b_proj(self.q_a_norm(self.q_a_proj(x)))
        else:
            q = self.q_proj(x)
        q = q.view(bsz, seq_len, self.n_heads, self.qk_head_dim).transpose(1, 2)
        q_nope, q_rope = torch.split(q, [self.qk_nope_head_dim, self.qk_rope_head_dim], dim=-1)
        q_rope = apply_rope(q_rope, cos, sin)
        q = torch.cat([q_nope, q_rope], dim=-1)

        # 2. Compress input into low-rank latent c_kv + shared decoupled k_rope
        compressed = self.kv_a_proj(x)
        c_kv, k_rope_new = torch.split(compressed, [self.kv_lora_rank, self.qk_rope_head_dim], dim=-1)
        c_kv = self.kv_a_norm(c_kv)
        k_rope_new = apply_rope(k_rope_new.unsqueeze(1), cos, sin)  # (B, 1, T, rope_dim)

        # 3. Append to compressed latent cache during autoregressive decoding
        if kv_cache is not None:
            prev_c_kv, prev_k_rope = kv_cache
            c_kv_full = torch.cat([prev_c_kv, c_kv], dim=1)
            k_rope_full = torch.cat([prev_k_rope, k_rope_new], dim=2)
        else:
            c_kv_full = c_kv
            k_rope_full = k_rope_new
        new_cache = (c_kv_full, k_rope_full)

        total_len = c_kv_full.size(1)

        # 4. Expand compressed latent vector back to per-head K_nope and V
        kv = self.kv_b_proj(c_kv_full).view(bsz, total_len, self.n_heads, self.qk_nope_head_dim + self.v_head_dim)
        k_nope, v = torch.split(kv, [self.qk_nope_head_dim, self.v_head_dim], dim=-1)
        k_nope = k_nope.transpose(1, 2)
        v = v.transpose(1, 2)
        k_rope = k_rope_full.expand(-1, self.n_heads, -1, -1)
        k = torch.cat([k_nope, k_rope], dim=-1)

        if self.use_qk_norm:
            q = self.q_norm(q)
            k = self.k_norm(k)

        # 5. Attention (uses fused FlashAttention/SDPA when no cache offset is active)
        if kv_cache is None or seq_len == total_len:
            out = F.scaled_dot_product_attention(
                q, k, v,
                dropout_p=self.dropout if self.training else 0.0,
                is_causal=True,
                scale=self.scale,
            )
        elif seq_len == 1:
            out = F.scaled_dot_product_attention(q, k, v, is_causal=False, scale=self.scale)
        else:
            past_len = total_len - seq_len
            mask = torch.ones(seq_len, total_len, dtype=torch.bool, device=x.device).tril(diagonal=past_len)
            out = F.scaled_dot_product_attention(q, k, v, attn_mask=mask, scale=self.scale)

        out = out.transpose(1, 2).contiguous().view(bsz, seq_len, self.n_heads * self.v_head_dim)
        return self.resid_drop(self.o_proj(out)), new_cache


class SwiGLU(nn.Module):
    def __init__(self, dim: int, inter_dim: int, dropout: float = 0.0):
        super().__init__()
        self.w_gate = nn.Linear(dim, inter_dim, bias=False)
        self.w_up = nn.Linear(dim, inter_dim, bias=False)
        self.w_down = nn.Linear(inter_dim, dim, bias=False)
        self.drop = nn.Dropout(dropout)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.drop(self.w_down(F.silu(self.w_gate(x)) * self.w_up(x)))


class SparseMoELayer(nn.Module):
    """
    Fine-Grained Sparse Mixture-of-Experts with:
      - Always-on shared expert(s) for universal knowledge/syntax
      - Top-K routed experts with sigmoid gating
      - Aux-loss-free dynamic expert bias balancing (DeepSeek-V3 style)
      - Optional router z-loss for numerical stability
    """

    def __init__(self, cfg: ModelConfig):
        super().__init__()
        self.n_routed_experts = cfg.n_routed_experts
        self.top_k = cfg.n_experts_per_tok
        self.bias_update_rate = cfg.router_bias_update_rate
        self.z_loss_coef = cfg.router_z_loss_coef

        self.gate = nn.Linear(cfg.dim, cfg.n_routed_experts, bias=False)
        self.register_buffer("expert_bias", torch.zeros(cfg.n_routed_experts))
        self.register_buffer("last_expert_counts", torch.zeros(cfg.n_routed_experts))

        self.experts = nn.ModuleList([
            SwiGLU(cfg.dim, cfg.moe_inter_dim, cfg.dropout)
            for _ in range(cfg.n_routed_experts)
        ])
        self.shared_experts = (
            SwiGLU(cfg.dim, cfg.moe_inter_dim * cfg.n_shared_experts, cfg.dropout)
            if cfg.n_shared_experts > 0
            else None
        )

    def forward(self, x: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        bsz, seq_len, dim = x.shape
        x_flat = x.view(-1, dim)
        n_tokens = x_flat.size(0)

        # Router logits & stability z-loss
        logits = self.gate(x_flat)
        z_loss = torch.logsumexp(logits.float(), dim=-1).pow(2).mean() * self.z_loss_coef

        # Sigmoid routing with aux-loss-free bias applied ONLY to top-k selection
        raw_scores = torch.sigmoid(logits.float())
        biased_scores = raw_scores + self.expert_bias.float()
        topk_idx = torch.topk(biased_scores, self.top_k, dim=-1).indices
        topk_weights = raw_scores.gather(dim=-1, index=topk_idx)
        topk_weights = (topk_weights / (topk_weights.sum(dim=-1, keepdim=True) + 1e-8)).to(x.dtype)

        # Dispatch tokens to selected experts
        out = torch.zeros_like(x_flat)
        counts = torch.zeros(self.n_routed_experts, device=x.device, dtype=torch.float32)

        for expert_id, expert in enumerate(self.experts):
            token_pos, slot_pos = torch.where(topk_idx == expert_id)
            if token_pos.numel() == 0:
                continue
            counts[expert_id] = token_pos.numel()
            routed_in = x_flat.index_select(0, token_pos)
            routed_out = expert(routed_in)
            w = topk_weights[token_pos, slot_pos].unsqueeze(-1)
            out.index_add_(0, token_pos, routed_out * w)

        # Aux-loss-free load balance update (no gradient injected into loss)
        if self.training and self.bias_update_rate > 0:
            with torch.no_grad():
                target = (n_tokens * self.top_k) / float(self.n_routed_experts)
                load_err = target - counts
                self.expert_bias.add_(self.bias_update_rate * torch.sign(load_err))
                self.last_expert_counts.copy_(counts)

        if self.shared_experts is not None:
            out = out + self.shared_experts(x_flat)

        return out.view(bsz, seq_len, dim), z_loss.to(x.dtype)


class FrontierBlock(nn.Module):
    def __init__(self, cfg: ModelConfig, layer_idx: int):
        super().__init__()
        self.is_moe = layer_idx >= cfg.n_dense_layers
        self.attn_norm = RMSNorm(cfg.dim, cfg.norm_eps)
        self.attn = MultiHeadLatentAttention(cfg)
        self.ffn_norm = RMSNorm(cfg.dim, cfg.norm_eps)
        self.ffn = SparseMoELayer(cfg) if self.is_moe else SwiGLU(cfg.dim, cfg.dense_inter_dim, cfg.dropout)

    def forward(
        self,
        x: torch.Tensor,
        cos: torch.Tensor,
        sin: torch.Tensor,
        kv_cache: Optional[tuple[torch.Tensor, torch.Tensor]] = None,
    ) -> tuple[torch.Tensor, tuple[torch.Tensor, torch.Tensor], torch.Tensor]:
        attn_out, new_cache = self.attn(self.attn_norm(x), cos, sin, kv_cache=kv_cache)
        x = x + attn_out
        if self.is_moe:
            ffn_out, z_loss = self.ffn(self.ffn_norm(x))
        else:
            ffn_out = self.ffn(self.ffn_norm(x))
            z_loss = x.new_zeros(())
        x = x + ffn_out
        return x, new_cache, z_loss


class AvalonFrontierModel(nn.Module):
    """Avalon Frontier-Class Sparse MoE + MLA + RoPE + SwiGLU Language Model."""

    def __init__(self, cfg: ModelConfig):
        super().__init__()
        self.cfg = cfg
        self.tok_emb = nn.Embedding(cfg.vocab_size, cfg.dim)
        self.emb_drop = nn.Dropout(cfg.dropout)
        self.layers = nn.ModuleList([FrontierBlock(cfg, i) for i in range(cfg.n_layers)])
        self.final_norm = RMSNorm(cfg.dim, cfg.norm_eps)
        self.lm_head = nn.Linear(cfg.dim, cfg.vocab_size, bias=False)
        if cfg.tie_word_embeddings:
            self.lm_head.weight = self.tok_emb.weight

        cos, sin = build_rope_cache(cfg.max_seq_len, cfg.qk_rope_head_dim, cfg.rope_theta)
        self.register_buffer("rope_cos", cos, persistent=False)
        self.register_buffer("rope_sin", sin, persistent=False)
        self.apply(self._init_weights)

    def _init_weights(self, module: nn.Module) -> None:
        if isinstance(module, nn.Linear):
            nn.init.normal_(module.weight, mean=0.0, std=0.02)
            if module.bias is not None:
                nn.init.zeros_(module.bias)
        elif isinstance(module, nn.Embedding):
            nn.init.normal_(module.weight, mean=0.0, std=0.02)

    def parameter_breakdown(self) -> dict:
        total = sum(p.numel() for p in self.parameters())
        routed_params = 0
        for layer in self.layers:
            if layer.is_moe:
                routed_params += sum(p.numel() for e in layer.ffn.experts for p in e.parameters())
        frac_inactive = (self.cfg.n_routed_experts - self.cfg.n_experts_per_tok) / max(1, self.cfg.n_routed_experts)
        active = int(total - routed_params * frac_inactive)
        return {
            "total_params": total,
            "active_params": active,
            "routed_expert_params": routed_params,
            "kv_cache": self.cfg.kv_cache_bytes_per_token(),
        }

    def forward(
        self,
        input_ids: torch.Tensor,
        labels: Optional[torch.Tensor] = None,
        kv_caches: Optional[list[tuple[torch.Tensor, torch.Tensor]]] = None,
        use_cache: bool = False,
    ) -> dict:
        bsz, seq_len = input_ids.shape
        past_len = kv_caches[0][0].size(1) if kv_caches is not None and kv_caches[0] is not None else 0
        end_pos = past_len + seq_len
        if end_pos > self.cfg.max_seq_len:
            raise ValueError(f"Position {end_pos} exceeds max_seq_len {self.cfg.max_seq_len}")

        cos = self.rope_cos[past_len:end_pos].to(input_ids.device)
        sin = self.rope_sin[past_len:end_pos].to(input_ids.device)

        x = self.emb_drop(self.tok_emb(input_ids))
        new_caches = [] if use_cache else None
        total_z_loss = x.new_zeros(())

        for i, layer in enumerate(self.layers):
            cache_i = kv_caches[i] if kv_caches is not None else None
            if self.cfg.grad_checkpointing and self.training and not use_cache:
                def _run(hidden, _layer=layer):
                    h_out, _, z_out = _layer(hidden, cos, sin, kv_cache=None)
                    return h_out, z_out
                x, z_l = checkpoint(_run, x, use_reentrant=False)
                new_c = None
            else:
                x, new_c, z_l = layer(x, cos, sin, kv_cache=cache_i)
            total_z_loss = total_z_loss + z_l
            if use_cache:
                new_caches.append(new_c)

        logits = self.lm_head(self.final_norm(x))
        loss = None
        if labels is not None:
            ce_loss = F.cross_entropy(
                logits.view(-1, logits.size(-1)),
                labels.view(-1),
                ignore_index=-100,
            )
            loss = ce_loss + total_z_loss / max(1, len(self.layers))

        return {"logits": logits, "loss": loss, "z_loss": total_z_loss, "kv_caches": new_caches}

    @torch.no_grad()
    def generate(
        self,
        prompt_ids: list[int],
        max_new_tokens: int = 128,
        temperature: float = 0.7,
        top_p: float = 0.9,
        top_k: int = 40,
        eos_id: Optional[int] = None,
        repetition_penalty: float = 1.05,
    ) -> list[int]:
        self.eval()
        device = next(self.parameters()).device
        clipped = prompt_ids[-(self.cfg.max_seq_len - 1):]
        idx = torch.tensor([clipped], dtype=torch.long, device=device)
        out = self(idx, use_cache=True)
        kv_caches = out["kv_caches"]
        logits = out["logits"][:, -1, :]

        generated: list[int] = []
        for _ in range(max_new_tokens):
            if kv_caches[0][0].size(1) >= self.cfg.max_seq_len:
                break
            next_logits = logits.clone()
            if repetition_penalty != 1.0 and generated:
                for tid in set(generated):
                    if next_logits[0, tid] > 0:
                        next_logits[0, tid] /= repetition_penalty
                    else:
                        next_logits[0, tid] *= repetition_penalty

            if temperature <= 1e-5:
                next_tok = torch.argmax(next_logits, dim=-1, keepdim=True)
            else:
                next_logits = next_logits / temperature
                if top_k > 0:
                    vals, _ = torch.topk(next_logits, min(top_k, next_logits.size(-1)))
                    next_logits[next_logits < vals[:, [-1]]] = float("-inf")
                if 0.0 < top_p < 1.0:
                    sorted_logits, sorted_idx = torch.sort(next_logits, descending=True)
                    cum_probs = torch.cumsum(F.softmax(sorted_logits, dim=-1), dim=-1)
                    cutoff = cum_probs > top_p
                    cutoff[..., 1:] = cutoff[..., :-1].clone()
                    cutoff[..., 0] = False
                    sorted_logits[cutoff] = float("-inf")
                    next_logits = sorted_logits.scatter(1, sorted_idx, sorted_logits)
                probs = F.softmax(next_logits, dim=-1)
                next_tok = torch.multinomial(probs, num_samples=1)

            tid = int(next_tok.item())
            if eos_id is not None and tid == eos_id:
                break
            generated.append(tid)
            step_out = self(next_tok, kv_caches=kv_caches, use_cache=True)
            kv_caches = step_out["kv_caches"]
            logits = step_out["logits"][:, -1, :]

        return generated

