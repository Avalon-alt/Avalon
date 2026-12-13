# Data

## training/avalon_training_seed.jsonl

Forty behavior examples supplied with the Avalon product spec. Each line is a JSON object with a
user request and the response Avalon should learn to give. They cover quiet done-reports, tool
use, asking only when a step is costly, honest uncertainty, code work, and subagent-style tasks.

The seed is the behavioral reference for prompt work and future fine-tuning. Phase 1 does not
train a model at runtime; the production prompts in `server/avalon/prompt.ts` encode the same
rules, and the seed stays in the repository as the source of truth for evaluating behavior
changes. To use it for offline evaluation, run each `messages[0].content` through a candidate
prompt and compare the result with the recorded assistant turn.

Keep the file unchanged when editing prompts so evaluations remain comparable.
