# Ava 0.4 beta training data

## Sources and handling

- `training/avalon_training_seed.jsonl` is the original 40-example synthetic behavior seed. Seven entries marked with invented/placeholder tool output are excluded by the trainer, leaving 33 usable examples.
- `training/avalon_training_shard_0.jsonl` is a converted, user-provided Markdown shard containing 5,000 question/answer records across English, math, comprehension, and coding. The conversion keeps the question, answer, category, difficulty level, and source record number; it omits the unrelated `Age` field. The upload parsed with no malformed records. Exact repeated question/answer pairs are deduplicated for indexing; the shard contains 2,588 distinct pairs and no conflicting answers for identical normalized prompts.

The shard was provided by the project owner. Its original provenance and answer correctness have not been independently established; the “Age” labels are not used as training content. Ava retrieves these stored examples rather than learning generalizable knowledge, so training on the shard does not validate every answer or enable new reasoning.

## Offline training

Run `pnpm train:ava` to deterministically rebuild `models/ava-0.4-beta.model.json` from both checked-in sources. The trainer rejects conflicting answers for the same normalized prompt, deduplicates repeated prompt/answer pairs, excludes the original seed’s annotated placeholder tool results, and makes no network calls. The current artifact contains 2,621 indexed examples (33 from the original seed and 2,588 from the uploaded shard) and 1,589 vocabulary terms.

The artifact is a TF-IDF retrieval index, not a transformer or general-purpose generative model. At runtime Ava tokenizes the query, weights terms with IDF, normalizes the query vector, and ranks stored examples by a vector dot product. A response is returned only when its score is at least 0.28, it shares at least two distinct terms, and at least 60% of distinct query terms overlap the best example; otherwise Ava falls back instead of stretching a merely similar example into an answer. This overlap check helps prevent a math template with different numbers from returning a stale answer.

Common arithmetic is handled separately by a deterministic in-process evaluator; Python is an optional best-effort tool and may be unavailable in a deployment. Live web search and page reading are separate services, not model inference. Ava does not synthesize novel reasoning or arbitrary prose, and its source-reachability verification does not independently validate factual correctness.
