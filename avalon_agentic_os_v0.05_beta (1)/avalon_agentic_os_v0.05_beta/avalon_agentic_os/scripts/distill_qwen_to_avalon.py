"""Prepare offline Qwen-teacher targets for Avalon SFT (not runtime inference).

Input JSONL rows must include a human-curated `prompt` field. The local Qwen model
is used only during this explicit data-generation job; results are written as JSONL
for review and subsequent Avalon training. This is teacher-generated SFT, not direct
weight conversion and not proof that the small Avalon student will match its teacher.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BRAIN_DIR = ROOT / "avalon_brain"
if str(BRAIN_DIR) not in sys.path:
    sys.path.insert(0, str(BRAIN_DIR))

from reference_model import OllamaReference  # noqa: E402

SYSTEM_PROMPT = (
    "You are an offline training-data teacher for Avalon. Answer the user's task clearly and accurately. "
    "For math, show a compact derivation; for code, provide complete safe code plus tests; for summaries, "
    "preserve important facts and caveats; for research, cite only sources included in the prompt. "
    "Do not claim to have executed code, browsed the web, or verified external facts."
)


def generate(input_path: Path, output_path: Path, teacher: OllamaReference,
             max_tokens: int, think: bool) -> tuple[int, int]:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    written = skipped = 0
    with input_path.open(encoding="utf-8") as source, output_path.open("w", encoding="utf-8") as target:
        for line_number, line in enumerate(source, 1):
            if not line.strip():
                continue
            row = json.loads(line)
            prompt = row.get("prompt")
            if not isinstance(prompt, str) or not prompt.strip():
                raise ValueError(f"Line {line_number}: expected a non-empty prompt string")
            answer = teacher.answer(
                prompt.strip(), system=SYSTEM_PROMPT, max_tokens=max_tokens, think=think
            )
            if not answer.strip():
                skipped += 1
                continue
            record = {
                "prompt": prompt.strip(),
                "response": answer.strip(),
                "teacher_model": teacher.model,
                "teacher_mode": "offline_local_reference_for_sft",
                "reviewed": False,
            }
            target.write(json.dumps(record, ensure_ascii=False) + "\n")
            target.flush()
            written += 1
            print(f"[{written}] generated target for input line {line_number}", flush=True)
    return written, skipped


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-jsonl", required=True, type=Path,
                        help="Human-curated prompts; one JSON object with a prompt field per line")
    parser.add_argument("--output-jsonl", required=True, type=Path,
                        help="Generated SFT records for review before Avalon training")
    parser.add_argument("--teacher-model", default="qwen3:8b")
    parser.add_argument("--max-tokens", type=int, default=768)
    parser.add_argument("--timeout", type=int, default=240)
    parser.add_argument("--think", action="store_true",
                        help="Enable the teacher's slow reasoning mode; may require a large token budget")
    args = parser.parse_args()
    if args.max_tokens <= 0 or args.timeout <= 0:
        parser.error("--max-tokens and --timeout must be positive")
    teacher = OllamaReference(model=args.teacher_model, timeout=args.timeout)
    written, skipped = generate(args.input_jsonl, args.output_jsonl, teacher,
                                args.max_tokens, args.think)
    print(f"Wrote {written} unreviewed teacher targets to {args.output_jsonl}; skipped {skipped}.")
    print("Review and correct every response before training; never treat teacher output as ground truth.")
    print("This script is a one-time offline training-data step. Avalon05 never calls Qwen at runtime.")


if __name__ == "__main__":
    main()
