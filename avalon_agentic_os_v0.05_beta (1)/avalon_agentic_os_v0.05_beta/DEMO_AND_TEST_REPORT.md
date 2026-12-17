# Avalon v0.05 Beta — verification and training report

## Runtime separation

Avalon05 does not call Qwen or another language model to answer user requests. The facade routes supported math and knowledge queries to its deterministic brain, web requests to explicit internet tools, and computer operations through explicit tool calls. The old Qwen fallback methods and switch have been removed.

Qwen was used only in an explicit local offline job to produce candidate training targets. The Ollama container is stopped. The historic smoke-test JSON files record earlier Qwen responses from the removed fallback; those responses came from Qwen, not Avalon's custom Frontier weights.

## Verification results

After removing the runtime fallback and again after the SFT trainer logging update, 28 brain/facade tests, all 5 web/computer suites, and all 8 Frontier suites passed. The GRPO smoke step was skipped as designed. The Frontier run emitted one tensor-to-scalar warning.

Avalon's deterministic brain covers selected exact arithmetic, narrow retrieval, and templates. Internet and computer functions use explicit tools. These tests do not establish general code generation, computer-use reliability, or broad reasoning.

## Offline Qwen-to-Avalon SFT experiment

The Qwen3-8B GGUF Q4_K_M file served as an offline teacher to generate six prompt/response candidates. The source is Apache-2.0; its size is 5,225,374,496 bytes and SHA-256 is `a3de86cd1c132c822487ededd47a324c50491393e6565cd14bafa40d0b8e686f`. Provenance and license details are in `models/qwen_reference/REFERENCE.md`.

The SFT run trained a custom Avalon Frontier beta model from random initialization. Qwen's GGUF tensors were not loaded into the student because Qwen and Frontier use incompatible architectures. The tokenizer was trained on the six examples. It has 676 tokens, and the model used a 640-token maximum sequence length.

The run used 2 CPU threads, batch size 1, 2 epochs, MuonAdamW, Muon learning rate 0.0005, and Adam learning rate 0.00001. The student has 6,745,344 parameters. The training log reported mean loss of 6.5066 in epoch 1 and 6.3346 in epoch 2.

Mean loss on the same six training examples decreased from 6.5569 before training to 6.2446 after training. There was no held-out evaluation. All six teacher targets remain marked unreviewed, so this result only shows that the training pipeline updated the student on those examples. It does not show improved general capability.

The final checkpoint, tokenizer, and machine-readable run metadata are in `checkpoints/offline_qwen_distill_beta_6examples/`. The checkpoint is an experimental 27 MB artifact, not a pretrained assistant. The sandbox has no GPU, so larger custom-model training remains impractical here.

## Historical Qwen trials

The earlier smoke-test JSON records a prime-number function, a tax calculation, and a short report summary. The live-research JSON records a Qwen model-card lookup. These were earlier Qwen inference trials, not Avalon training results or evidence of the current runtime's capabilities.

## Sandbox notes

The sandbox has six CPU cores and CPU-only PyTorch 2.16.0. Docker bridge networking lacked the kernel iptables `raw` table, so the local Ollama service used loopback host networking. The Qwen container is stopped. The source ZIP excludes model binaries, Ollama's internal store, virtual environments, and checkpoint binaries; those assets are distributed separately.

The computer service's no-password VNC endpoint must not be exposed publicly. Its current isolation is for development, not hardened multi-user use.
