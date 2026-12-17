"""
Critic-Free GRPO / RLVR (Reinforcement Learning with Verifiable Rewards) Trainer.
Implements:
  - Group rollout sampling per prompt (no separate critic/value network)
  - Group-normalized advantages
  - DAPO-style Clip-Higher asymmetric PPO clipping (eps_low / eps_high)
  - Reference-policy KL penalty
  - Deterministic verifiable rewards (exact math check + Python unit tests + <think> format)
"""
import argparse
import copy
import json
import os

import torch
import torch.nn.functional as F

from .configs import ModelConfig
from .model import AvalonFrontierModel
from .tokenizer import AvalonTokenizer
from .verifiers import score_reasoning_completion


def sequence_logprobs(model: AvalonFrontierModel, prompt_ids: list[int], completion_ids: list[int], device: torch.device) -> torch.Tensor:
    full = prompt_ids + completion_ids
    inp = torch.tensor([full[:-1]], dtype=torch.long, device=device)
    tgt = torch.tensor([full[1:]], dtype=torch.long, device=device)
    logits = model(inp)["logits"]
    logp = F.log_softmax(logits.float(), dim=-1)
    token_lp = logp.gather(-1, tgt.unsqueeze(-1)).squeeze(-1)
    # Extract log-probs corresponding strictly to completion tokens
    start = max(0, len(prompt_ids) - 1)
    return token_lp[0, start:]


def grpo_step(
    policy: AvalonFrontierModel,
    ref_policy: AvalonFrontierModel,
    tokenizer: AvalonTokenizer,
    task: dict,
    optimizer: torch.optim.Optimizer,
    device: torch.device,
    group_size: int = 4,
    max_new_tokens: int = 64,
    eps_low: float = 0.2,
    eps_high: float = 0.28,
    kl_coef: float = 0.02,
) -> dict:
    prompt_text = f"<|bos|><|user|>{task['prompt']}<|assistant|>"
    prompt_ids = tokenizer.encode(prompt_text)

    completions_ids = []
    rewards = []
    with torch.no_grad():
        for _ in range(group_size):
            gen_ids = policy.generate(prompt_ids, max_new_tokens=max_new_tokens, temperature=0.8, eos_id=tokenizer.eos_id)
            if not gen_ids:
                gen_ids = [tokenizer.eos_id]
            text = tokenizer.decode(gen_ids)
            r = score_reasoning_completion(text, task)
            completions_ids.append(gen_ids)
            rewards.append(r)

    r_tensor = torch.tensor(rewards, dtype=torch.float32, device=device)
    mean_r = r_tensor.mean()
    std_r = r_tensor.std(unbiased=False) + 1e-6
    advantages = (r_tensor - mean_r) / std_r

    if std_r.item() < 1e-4:
        return {"mean_reward": float(mean_r.item()), "loss": 0.0, "skipped": True}

    policy.train()
    optimizer.zero_grad(set_to_none=True)
    total_loss = torch.zeros((), device=device)

    for comp_ids, adv in zip(completions_ids, advantages):
        with torch.no_grad():
            old_lp = sequence_logprobs(policy, prompt_ids, comp_ids, device).detach()
            ref_lp = sequence_logprobs(ref_policy, prompt_ids, comp_ids, device).detach()
        cur_lp = sequence_logprobs(policy, prompt_ids, comp_ids, device)

        ratio = torch.exp(cur_lp - old_lp)
        # DAPO-style asymmetric Clip-Higher preserves exploration entropy
        clipped = torch.clamp(ratio, 1.0 - eps_low, 1.0 + eps_high)
        surr = torch.min(ratio * adv, clipped * adv)
        # Unbiased non-negative KL estimator: exp(ref - cur) - (ref - cur) - 1
        kl = torch.exp(torch.clamp(ref_lp - cur_lp, -10.0, 10.0)) - (ref_lp - cur_lp) - 1.0
        pg_loss = -(surr - kl_coef * kl).mean()
        total_loss = total_loss + pg_loss / float(group_size)

    total_loss.backward()
    torch.nn.utils.clip_grad_norm_(policy.parameters(), 1.0)
    optimizer.step()
    return {"mean_reward": float(mean_r.item()), "loss": float(total_loss.item()), "skipped": False}


def main():
    parser = argparse.ArgumentParser(description="Avalon Frontier GRPO / RLVR Post-Training")
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--tokenizer", required=True)
    parser.add_argument("--tasks-jsonl", required=True)
    parser.add_argument("--out-ckpt", default="./checkpoints/rlvr_latest.pt")
    parser.add_argument("--group-size", type=int, default=4)
    parser.add_argument("--lr", type=float, default=1e-5)
    parser.add_argument("--steps", type=int, default=20)
    args = parser.parse_args()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    tok = AvalonTokenizer.load(args.tokenizer)
    ckpt = torch.load(args.checkpoint, map_location=device, weights_only=False)
    cfg = ModelConfig.from_dict(ckpt["config"])

    policy = AvalonFrontierModel(cfg).to(device)
    policy.load_state_dict(ckpt["model_state"])
    ref_policy = copy.deepcopy(policy).eval()
    for p in ref_policy.parameters():
        p.requires_grad = False

    with open(args.tasks_jsonl, "r", encoding="utf-8") as f:
        tasks = [json.loads(line) for line in f if line.strip()]

    optimizer = torch.optim.AdamW(policy.parameters(), lr=args.lr)
    for step in range(1, args.steps + 1):
        task = tasks[(step - 1) % len(tasks)]
        stats = grpo_step(policy, ref_policy, tok, task, optimizer, device, group_size=args.group_size)
        print(f"[RLVR step {step:4d}/{args.steps}] mean_reward={stats['mean_reward']:.3f} loss={stats['loss']:.4f}")

    os.makedirs(os.path.dirname(args.out_ckpt) or ".", exist_ok=True)
    torch.save({"config": cfg.to_dict(), "model_state": policy.state_dict()}, args.out_ckpt)
    print(f"[RLVR] Saved post-trained checkpoint -> {args.out_ckpt}")


if __name__ == "__main__":
    main()

