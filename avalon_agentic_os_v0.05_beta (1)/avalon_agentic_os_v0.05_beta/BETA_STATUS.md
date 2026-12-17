# Avalon v0.05 Beta — scope and readiness

## User goals mapped to current status

| Goal | Current status | Remaining work |
|---|---|---|
| Use the internet | Avalon has explicit public search and page-reader tools. The sandbox fallback previously returned only one Wikipedia result. | Configure a wider search source, improve citations/freshness, and strengthen redirect/DNS-rebinding defenses. |
| Have its own computer | Workspace, shell, browser, and virtual desktop tools are present. The agentic verification suite passed. | Harden isolation and test on a host with working Docker bridge/iptables support. |
| Code | A few deterministic templates exist. Avalon does not call Qwen or another model at runtime. | Train and evaluate its own custom model; expand code tests and use a hardened execution sandbox. |
| Reason and comprehend | Narrow deterministic inference is available. There is no evidence of general reasoning or comprehension. | Build reviewed training data, train the custom model, and measure on held-out tasks. |
| Do math | Exact arithmetic and selected symbolic/numerical operations are implemented and tested. | Expand domains, test edge cases, and measure general math performance. |
| Use Qwen weights for training | Qwen3-8B GGUF generated six offline teacher targets. A random-start 6.745M Frontier beta was SFT-trained for two CPU epochs on those unreviewed examples; training-set loss decreased, with no held-out evaluation. | Review and expand the data, then train at useful scale and evaluate on held-out tasks with suitable compute. |
| Frontier-model parity | Not achieved. No evidence supports parity with GPT-6.0 or Claude Opus 5.4. | This would require major compute, data, model, tool-use, evaluation, and safety work. |

## Training constraint

The Qwen3 checkpoint is architecturally incompatible with Avalon's custom Frontier model. The offline teacher-generated SFT route was exercised on a random-initialized small Frontier model. Its six training examples were not reviewed, and the run has no held-out evaluation. This CPU-only sandbox has no GPU for larger training. The experimental checkpoint is not evidence of broad capability or model parity.

## Release checks

- Keep service ports private. Use non-default secrets, authentication, and restrictive CORS before deployment.
- After provider removal and again after the SFT trainer logging update, 28 brain/facade tests, 5 web/computer suites, and 8 Frontier suites passed. The GRPO smoke step was skipped as designed.
- Add SSRF redirect tests, malicious HTML tests, tool-approval tests, and resource-exhaustion tests in a hardened environment.
- Benchmark on held-out tasks and publish measured pass rates. Do not make parity claims from smoke tests.
