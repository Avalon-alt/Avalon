# Ava 0.4 beta training data

## Source

`training/avalon_training_seed.jsonl` contains 40 synthetic behavior examples created for the Avalon product specification. They demonstrate short answers, reasoning, tool use, uncertainty, and work-style conventions. They are not collected user conversations, a large language corpus, or evidence of broad factual knowledge.

The trainer excludes every example explicitly annotated as containing invented placeholder tool results. The current artifact therefore contains 33 examples.

## Offline training

Run `pnpm train:ava` to deterministically rebuild `models/ava-0.4-beta.model.json` from the checked-in seed. The Python script produces a TF-IDF vector index with 226 terms and normalized example vectors. At runtime, `server/avalon/llm.ts` ranks the input against those vectors and returns an answer only when the match clears a conservative confidence threshold.

This is a small local retrieval model, not a transformer, neural language model, or general-purpose generative LLM. No remote inference API is called. Ava can return a close training example, route simple supported calculations to Avalon’s local Python runner, and invoke Avalon’s existing live-search/page-reading tools when requested. When the request has no sufficiently close example, it reports the limitation instead of inventing an answer.

Ava’s current limitations are substantial: the retrieval model does not generate novel reasoning or arbitrary prose, the initial rule-based tool routing is narrow, and the UI’s Verify option checks cited-source reachability only. It does not independently validate claim truth or arithmetic. Search itself reaches external public information sources; database persistence uses Supabase as configured by the project.

Keep the seed unchanged when editing prompts so the checked-in examples remain reproducible. Add new reviewed examples to expand coverage, and avoid adding fabricated search results or tool outputs as training targets.
