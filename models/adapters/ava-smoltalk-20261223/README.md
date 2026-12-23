---
base_model: Qwen/Qwen3-0.6B-Base
library_name: peft
---

# Ava SmolTalk LoRA adapter (research, not in production)

LoRA rank 8 (alpha 16) on Qwen3-0.6B-Base (Apache-2.0, see LICENSE_QWEN3), trained
on 2026-12-23 with `scripts/train/train_ava.py` on filtered HuggingFaceTB/smoltalk
`smol-magpie-ultra` and `smol-constraints` (Apache-2.0). Training stopped at its
30-minute limit, 74% of one epoch. The website does not use this model.

## Results (lenient "right answer appears in the reply" scoring)

| Model | Eval questions passed | Held-out SmolTalk loss |
|---|---|---|
| Base | 4 / 728 | 1.209 |
| Previous pilot adapter | 384 / 728 | 1.133 |
| This adapter | 430 / 728 | 1.069 |

Known weaknesses: percent change, compound interest and roots scored 0; derivatives
got worse than the pilot (4/14 vs 11/14); reading comprehension is unreliable.

## Use

Stop generation at `<|im_end|>`; the tokenizer's default stop token is
`<|endoftext|>`, so without this the model keeps writing after its answer.
The scores above were measured without that stop setting.
