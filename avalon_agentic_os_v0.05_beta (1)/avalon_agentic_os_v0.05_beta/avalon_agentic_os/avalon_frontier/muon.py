"""
Hybrid Muon + AdamW Optimizer.
Muon applies Newton-Schulz orthogonalized momentum updates to 2D hidden weight matrices
(storing 1 momentum buffer instead of AdamW's 2), while AdamW updates embeddings, norms,
router gates, biases, and lm_head.
"""
import math
import torch
from torch.optim import Optimizer


def zeropower_via_newtonschulz5(G: torch.Tensor, steps: int = 5) -> torch.Tensor:
    """Approximates the orthogonal polar factor of 2D matrix G using quintic Newton-Schulz."""
    assert G.ndim == 2
    a, b, c = 3.4445, -4.7750, 2.0315
    X = G.float()
    transposed = False
    if X.size(0) > X.size(1):
        X = X.T
        transposed = True
    norm = X.norm() + 1e-7
    X = X / norm
    for _ in range(steps):
        A = X @ X.T
        B = b * A + c * (A @ A)
        X = a * X + B @ X
    if transposed:
        X = X.T
    return X.to(G.dtype)


class MuonAdamW(Optimizer):
    def __init__(
        self,
        model: torch.nn.Module,
        muon_lr: float = 0.02,
        adam_lr: float = 3e-4,
        momentum: float = 0.95,
        betas: tuple[float, float] = (0.9, 0.95),
        weight_decay: float = 0.01,
        ns_steps: int = 5,
    ):
        muon_params, adam_decay, adam_nodecay = [], [], []
        for name, p in model.named_parameters():
            if not p.requires_grad:
                continue
            is_excluded = (
                p.ndim != 2
                or "tok_emb" in name
                or "lm_head" in name
                or "norm" in name
                or "gate.weight" in name
            )
            if is_excluded:
                if p.ndim < 2 or "norm" in name or "bias" in name:
                    adam_nodecay.append(p)
                else:
                    adam_decay.append(p)
            else:
                muon_params.append(p)

        param_groups = [
            {"params": muon_params, "kind": "muon", "lr": muon_lr, "momentum": momentum, "weight_decay": weight_decay, "ns_steps": ns_steps},
            {"params": adam_decay, "kind": "adamw", "lr": adam_lr, "betas": betas, "weight_decay": weight_decay, "eps": 1e-8},
            {"params": adam_nodecay, "kind": "adamw", "lr": adam_lr, "betas": betas, "weight_decay": 0.0, "eps": 1e-8},
        ]
        super().__init__(param_groups, defaults={})

    @torch.no_grad()
    def step(self, closure=None):
        loss = closure() if closure is not None else None
        for group in self.param_groups:
            if group["kind"] == "muon":
                lr = group["lr"]
                mu = group["momentum"]
                wd = group["weight_decay"]
                ns_steps = group["ns_steps"]
                for p in group["params"]:
                    if p.grad is None:
                        continue
                    g = p.grad
                    state = self.state[p]
                    if "momentum_buffer" not in state:
                        state["momentum_buffer"] = torch.zeros_like(g)
                    buf = state["momentum_buffer"]
                    buf.mul_(mu).add_(g)
                    # Nesterov momentum lookahead
                    g_nesterov = g + mu * buf
                    ortho = zeropower_via_newtonschulz5(g_nesterov, steps=ns_steps)
                    # Aspect-ratio scaling keeps update RMS consistent across layer shapes
                    scale = max(1.0, p.size(0) / max(1, p.size(1))) ** 0.5
                    if wd > 0:
                        p.mul_(1.0 - lr * wd)
                    p.add_(ortho, alpha=-lr * 0.2 * scale)
            else:
                lr = group["lr"]
                b1, b2 = group["betas"]
                wd = group["weight_decay"]
                eps = group["eps"]
                for p in group["params"]:
                    if p.grad is None:
                        continue
                    g = p.grad
                    state = self.state[p]
                    if "step" not in state:
                        state["step"] = 0
                        state["exp_avg"] = torch.zeros_like(p)
                        state["exp_avg_sq"] = torch.zeros_like(p)
                    state["step"] += 1
                    t = state["step"]
                    exp_avg, exp_avg_sq = state["exp_avg"], state["exp_avg_sq"]
                    exp_avg.mul_(b1).add_(g, alpha=1.0 - b1)
                    exp_avg_sq.mul_(b2).addcmul_(g, g, value=1.0 - b2)
                    bc1 = 1.0 - b1 ** t
                    bc2 = 1.0 - b2 ** t
                    if wd > 0:
                        p.mul_(1.0 - lr * wd)
                    denom = (exp_avg_sq.sqrt() / math.sqrt(bc2)).add_(eps)
                    p.addcdiv_(exp_avg, denom, value=-lr / bc1)
        return loss

