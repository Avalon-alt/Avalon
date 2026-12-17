# Avalon hybrid adaptation pilot results

The offline LoRA pilot completed on Qwen3-0.6B-Base and produced a merged Avalon-derived checkpoint. Validation loss fell 14.54% on the sample’s in-source holdout after one epoch, but a local prompt check failed an exact-format instruction. The user has since authorized this derived checkpoint to answer suitable requests locally inside Ava05. That integration does not establish general-purpose capability.

## Training run

The base model was loaded from the local project directory with offline-only Transformers settings. Qwen3-0.6B-Base is an Apache-2.0 pretrained causal language model. [1] [2] No hosted model API or request-time provider was used. The original base remains training/research-only and is not loaded by Ava05.

Training used LoRA rank 8, learning rate 0.0001, one epoch, 384-token sequences, batch size 1, and gradient accumulation 8. The run updated 5,046,272 LoRA parameters out of 601,096,192 total parameters. CPU training took 4,075 seconds, about 68 minutes.

The JSONL sample contains 320 dialogues: 288 train and 32 validation. Chat-template encoding produced 322 train assistant turns and 33 validation turns. Baseline validation loss was 1.2197; final validation loss was 1.0424. This is a 14.54% decrease on the sample’s held-out split, not an independent benchmark.

## Data review

The sample uses 160 records each from the `smol-magpie-ultra` and `smol-constraints` subsets. The dataset card identifies these newer subsets as Apache-2.0. [3] The sampler requires source quality `good` for Magpie and records provenance, license, and split metadata.

Spot-checks found a hallucinated detail in `smol-summarize`, an unsupported added outcome in `smol-rewrite`, a misleading missing-data explanation in Magpie, and an imprecise quantum-entanglement explanation in constraints. The summary and rewrite subsets were excluded. The two identified retained-source topics are screened from this sample. Other examples remain synthetic and have not all been manually reviewed.

## Behavior and regression checks

The merged checkpoint loaded from local files and generated a correct response to “What is 6 times 7?” It did not follow a separate request for exactly three bullet points containing “ocean.” Instead, it produced a prose paragraph and began repeating the prompt at the generation limit. The prompt check is qualitative and small. It shows that lower validation loss did not establish reliable instruction following.

After Ava05 routing was added, a real CPU request passed through the facade with offline Transformers flags. The model returned a relevant answer about recycling paper. The same smoke test confirmed that “what is 6 times 7” still returned the deterministic answer `6 * 7 = 42` without model inference.

Regression checks passed: `verify_all.py` passed all eight Frontier checks; the Web/Search/Computer integration suite passed all five groups; Ava05 facade tests passed 12 cases; and Avalon brain tests passed 21 cases. Tests cover mocked local routing, unsupported code generation, local opt-out, missing-manifest errors, deterministic math, memory routing, explicit web access, and explicit computer tools.

A real search request first encountered Wikipedia HTTP 429 and empty results from the legacy DuckDuckGo parser. A DuckDuckGo Lite fallback was added; the same explicit Ava05 search then returned Python documentation results. A temporary-workspace file write/read test also passed.

Transformers 4.57.6 and PEFT 0.22.0 completed training, but PEFT emitted a deprecation warning for Transformers versions below 5.6. The inference loader uses `fix_mistral_regex=True` for the exported tokenizer and the current `dtype` argument for model loading.

## Artifacts and runtime boundary

The merged weights are in `checkpoints/ava_hybrid_qwen3_06b_pilot/avalon_model/model.safetensors`. The adjacent `avalon_adaptation_manifest.json` records the configuration, losses, dataset hash, and base and merged weight hashes. The LoRA adapter and full training log are in the parent checkpoint directory.

Ava05 lazily loads only the merged Avalon-derived local checkpoint for suitable ordinary-language and unsupported code-generation requests. Deterministic math, custom memory/teaching operations, explicit research, code execution, web access, and computer tools retain their own routes. The explicit Ava05 tool method is still required to execute web or computer actions. `AVALON05_LOCAL_MODEL_PATH` or the constructor’s `local_model_path` selects the local artifact; `local_model_enabled=False` disables the local route. No hosted model/provider call is implemented.

The pilot remains limited by one training epoch, a small synthetic sample, an in-source validation split, and a failed exact-format probe. Ava05 integration is a local pilot, not production approval or evidence that Avalon matches frontier assistants.

## References

[1]: https://huggingface.co/Qwen/Qwen3-0.6B-Base "Qwen3-0.6B-Base model card"
[2]: https://huggingface.co/Qwen/Qwen3-0.6B-Base/blob/main/LICENSE "Qwen3-0.6B-Base license"
[3]: https://huggingface.co/datasets/HuggingFaceTB/smoltalk "SmolTalk dataset card"
