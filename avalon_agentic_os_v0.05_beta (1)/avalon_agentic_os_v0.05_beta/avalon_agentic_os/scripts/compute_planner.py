"""
Compute, VRAM & Buy-vs-Rent Hardware Planner (December 2026 market reference rates).
Computes approximate dense/active training FLOPs (C ≈ 6 * N_active * D_tokens),
wall-clock time at realistic MFU, and hardware acquisition vs cloud rental costs.
"""
import argparse

# BF16/FP8 effective TFLOPs specs and approximate Dec 2026 market pricing (USD)
GPU_SPECS = {
    "rtx5090": {"vram_gb": 32, "bf16_tflops": 209, "buy_card_usd": 6499, "cloud_hr_usd": 0.76},
    "h100_sxm": {"vram_gb": 80, "bf16_tflops": 989, "buy_card_usd": 35600, "cloud_hr_usd": 2.86},
    "h200_sxm": {"vram_gb": 141, "bf16_tflops": 989, "buy_card_usd": 46250, "cloud_hr_usd": 3.99},  # 8x HGX ~$370K
    "b200_sxm": {"vram_gb": 180, "bf16_tflops": 2250, "buy_card_usd": 62500, "cloud_hr_usd": 5.99}, # 8x HGX ~$500K
}


def estimate(total_params_b: float, active_params_b: float, tokens_b: float, gpu: str, num_gpus: int, mfu: float = 0.40):
    spec = GPU_SPECS[gpu]
    flops = 6.0 * (active_params_b * 1e9) * (tokens_b * 1e9)
    eff_flops_per_sec = spec["bf16_tflops"] * 1e12 * mfu * num_gpus
    seconds = flops / eff_flops_per_sec
    hours = seconds / 3600.0
    days = hours / 24.0

    # Rough training VRAM: BF16 weights (2B) + grads (2B) + FP32 master+Muon/Adam (~8B mixed) ≈ 12 bytes/param
    min_vram_gb = total_params_b * 12.0
    cluster_vram_gb = spec["vram_gb"] * num_gpus

    return {
        "gpu": gpu,
        "num_gpus": num_gpus,
        "total_flops": flops,
        "chinchilla_20x_tokens_b": round(active_params_b * 20.0, 1),
        "estimated_days": round(days, 2),
        "estimated_gpu_hours": round(hours * num_gpus, 1),
        "min_training_vram_gb": round(min_vram_gb, 1),
        "cluster_vram_gb": cluster_vram_gb,
        "fits_in_vram": cluster_vram_gb >= min_vram_gb,
        "cloud_cost_usd": round(hours * num_gpus * spec["cloud_hr_usd"], 2),
        "buy_hardware_est_usd": round(num_gpus * spec["buy_card_usd"], 2),
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--total-b", type=float, required=True, help="Total params in billions")
    p.add_argument("--active-b", type=float, required=True, help="Active params per token in billions")
    p.add_argument("--tokens-b", type=float, required=True, help="Training tokens in billions")
    p.add_argument("--gpu", choices=list(GPU_SPECS.keys()), default="h200_sxm")
    p.add_argument("--num-gpus", type=int, default=8)
    p.add_argument("--mfu", type=float, default=0.40)
    args = p.parse_args()
    res = estimate(args.total_b, args.active_b, args.tokens_b, args.gpu, args.num_gpus, args.mfu)
    for k, v in res.items():
        print(f"{k}: {v}")


if __name__ == "__main__":
    main()

