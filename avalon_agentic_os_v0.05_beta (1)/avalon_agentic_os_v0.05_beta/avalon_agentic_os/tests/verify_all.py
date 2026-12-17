"""Comprehensive end-to-end verification suite for Avalon Frontier Beta."""
import os
import sys
import tempfile

import torch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from avalon_frontier.configs import get_preset
from avalon_frontier.data import MemmapShardDataset, write_bin_shard
from avalon_frontier.model import AvalonFrontierModel
from avalon_frontier.muon import MuonAdamW, zeropower_via_newtonschulz5
from avalon_frontier.tokenizer import AvalonTokenizer
from avalon_frontier.train_rlvr import grpo_step
from avalon_frontier.train_sft import encode_sft_example, pad_batch
from avalon_frontier.verifiers import run_python_tests, safe_eval_math, score_reasoning_completion
from scripts.compute_planner import estimate


def main():
    torch.manual_seed(0)
    device = torch.device("cpu")

    # 1. Config & MLA KV-cache compression math
    cfg = get_preset("beta")
    model = AvalonFrontierModel(cfg).to(device)
    breakdown = model.parameter_breakdown()
    assert breakdown["active_params"] < breakdown["total_params"], breakdown
    assert breakdown["kv_cache"]["cache_savings_pct"] > 50.0, breakdown
    print("[PASS] 1. Model build + active/total MoE params + MLA KV cache savings:", breakdown)

    # 2. Forward, backward & aux-loss-free MoE routing bias update
    bias_before = model.layers[1].ffn.expert_bias.clone()
    x = torch.randint(0, cfg.vocab_size, (2, 16), device=device)
    y = torch.randint(0, cfg.vocab_size, (2, 16), device=device)
    out = model(x, labels=y)
    assert torch.isfinite(out["loss"]), out["loss"]
    out["loss"].backward()
    assert not torch.equal(bias_before, model.layers[1].ffn.expert_bias), "MoE bias did not update!"
    print("[PASS] 2. Forward/backward + aux-loss-free MoE bias balancing verified, loss =", round(float(out["loss"]), 4))

    # 3. MLA KV-cache equivalence (cached incremental decode matches full-sequence logits)
    model.eval()
    with torch.no_grad():
        seq = torch.randint(0, cfg.vocab_size, (1, 10), device=device)
        full_logits = model(seq)["logits"]
        prefill = model(seq[:, :6], use_cache=True)
        step_logits = model(seq[:, 6:], kv_caches=prefill["kv_caches"], use_cache=True)["logits"]
        max_diff = (full_logits[:, 6:, :] - step_logits).abs().max().item()
        assert max_diff < 1e-4, f"KV cache mismatch: {max_diff}"
    print(f"[PASS] 3. MLA latent KV-cache exact equivalence verified (max_diff={max_diff:.2e})")

    # 4. Muon Newton-Schulz orthogonalization & hybrid optimizer step
    G = torch.randn(32, 64)
    Q = zeropower_via_newtonschulz5(G, steps=5)
    assert Q.shape == G.shape and torch.isfinite(Q).all()
    opt = MuonAdamW(model, muon_lr=0.01, adam_lr=3e-4)
    model.train()
    opt.zero_grad()
    loss_before = model(x, labels=y)["loss"]
    loss_before.backward()
    opt.step()
    loss_after = model(x, labels=y)["loss"]
    print(f"[PASS] 4. Muon+AdamW step verified (loss {loss_before.item():.4f} -> {loss_after.item():.4f})")

    # 5. Tokenizer + memmap shard pipeline
    with tempfile.TemporaryDirectory() as tmp:
        tok = AvalonTokenizer()
        sample = "Avalon learns Python code and math reasoning. <|think|>2 + 2 = 4<|/think|>"
        tok.train(sample * 10, target_vocab_size=360)
        ids = tok.encode(sample)
        assert tok.decode(ids) == sample, tok.decode(ids)
        shard = os.path.join(tmp, "train.bin")
        write_bin_shard(ids * 20, shard)
        ds = MemmapShardDataset(shard, seq_len=16)
        bx, by = ds.sample_batch(2, device)
        assert bx.shape == (2, 16) and by.shape == (2, 16)
        print("[PASS] 5. Tokenizer special tokens + uint32 memmap shard streaming verified")

        # 6. SFT prompt masking check
        sx, sy = encode_sft_example(tok, "What is 2+2?", "<|think|>sum<|/think|><answer>4</answer>", max_seq_len=128)
        assert sy[0] == -100 and any(t != -100 for t in sy), "Prompt masking failed"
        px, py = pad_batch([(sx, sy)], tok.pad_id, device)
        assert px.shape == py.shape
        print("[PASS] 6. SFT prompt masking verified")

    # 7. Verifiable rewards (math + Python unit test execution) + GRPO step
    assert abs(safe_eval_math("sqrt(144) + 3^3") - 39.0) < 1e-6
    ok, msg = run_python_tests("def add(a,b): return a+b", "assert add(2,3)==5")
    assert ok, msg
    r_good = score_reasoning_completion("<|think|>done<|/think|><answer>39</answer>", {"type": "math", "answer": 39})
    assert abs(r_good - 1.2) < 1e-6
    # Verify GRPO forward/backward runs cleanly without error
    ref = AvalonFrontierModel(cfg).to(device).eval()
    ref.load_state_dict(model.state_dict())
    grpo_opt = torch.optim.AdamW(model.parameters(), lr=1e-5)
    res_g = grpo_step(model, ref, tok, {"prompt": "2+2?", "type": "math", "answer": 4}, grpo_opt, device, group_size=2, max_new_tokens=6)
    assert "mean_reward" in res_g
    print("[PASS] 7. Verifiable rewards + critic-free GRPO/RLVR step verified:", res_g)

    # 8. Compute planner sanity check
    plan = estimate(total_params_b=16.0, active_params_b=2.4, tokens_b=50.0, gpu="h200_sxm", num_gpus=8)
    assert plan["fits_in_vram"] is True
    print("[PASS] 8. Compute planner verified:", plan)

    print("\nALL 8 AVALON FRONTIER VERIFICATION SUITES PASSED.")


if __name__ == "__main__":
    main()

