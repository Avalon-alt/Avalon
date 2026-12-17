# Avalon SFT sample review notes

- Dataset source: `HuggingFaceTB/smoltalk`; only the new subsets explicitly listed under Apache-2.0 in its official dataset card are eligible.
- A spot-check of `smol-summarize` found a summary that introduced an unrelated Holocaust reference into a Ganges River Delta research-trip message. The entire summary subset is therefore excluded from the pilot.
- A spot-check of `smol-rewrite` found an answer that added an unsupported outcome not present in the source story. The rewrite subset is excluded.
- `smol-magpie-ultra` includes source-provided `quality` and `reward_model_score` fields. The sample script retains those fields and admits only rows whose source quality is `good`.
- Spot-checks also found a misleading missing-data explanation in Magpie and an imprecise quantum-entanglement explanation in constraints. The sampler screens these identified topics. Other rows in both retained subsets remain unreviewed.
- `smol-constraints` has no equivalent per-row quality field. Every selected row remains marked `content_reviewed: false`.
- The generated validation split is an in-source holdout, not an independent benchmark. No broad capability claim should be based on its loss.
