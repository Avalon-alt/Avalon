#!/usr/bin/env python3
"""Train Ava 0.4 beta's local TF-IDF retrieval index from checked-in Avalon corpora.

This is a small retrieval model, not a generative transformer. It has no network calls.
"""
from __future__ import annotations

import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCES = [
    ROOT / "data/training/avalon_training_seed.jsonl",
    ROOT / "data/training/avalon_training_shard_0.jsonl",
]
OUTPUT = ROOT / "data/models/ava-0.4-beta.model.json"
TOKEN_RE = re.compile(r"[\w']+", re.UNICODE)
EXCLUDE_NOTE_TERMS = ("invented", "placeholder", "test output")


def tokens(text: str) -> list[str]:
    return [t.casefold() for t in TOKEN_RE.findall(text) if len(t) > 1]


def main() -> None:
    examples = []
    seen_pairs: set[tuple[str, str]] = set()
    answers_by_query: dict[str, str] = {}
    for source in SOURCES:
        if not source.exists():
            raise SystemExit(f"Missing training source: {source.relative_to(ROOT)}")
        for line_no, line in enumerate(source.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            row = json.loads(line)
            note = str(row.get("note", "")).casefold()
            if any(term in note for term in EXCLUDE_NOTE_TERMS):
                continue
            messages = row.get("messages", [])
            user = next((m.get("content", "") for m in messages if m.get("role") == "user" and isinstance(m.get("content"), str)), "")
            answers = [m.get("content", "") for m in messages if m.get("role") == "assistant" and isinstance(m.get("content"), str) and m.get("content", "").strip()]
            if not user.strip() or not answers:
                continue
            query = user.strip()
            answer = answers[-1].strip()
            query_key = " ".join(query.casefold().split())
            answer_key = " ".join(answer.casefold().split())
            previous_answer = answers_by_query.get(query_key)
            if previous_answer is not None and previous_answer != answer_key:
                raise SystemExit(f"Conflicting answers for repeated prompt in {source.relative_to(ROOT)}:{line_no}: {query[:120]!r}")
            answers_by_query[query_key] = answer_key
            pair_key = (query_key, answer_key)
            if pair_key in seen_pairs:
                continue
            term_counts = Counter(tokens(query))
            if not term_counts:
                continue
            seen_pairs.add(pair_key)
            examples.append({"id": row.get("id", f"{source.stem}-{line_no}"), "category": row.get("category", "general"), "query": query, "answer": answer, "counts": term_counts})

    if not examples:
        raise SystemExit("Training corpus produced no usable examples")

    document_frequency: Counter[str] = Counter()
    for example in examples:
        document_frequency.update(example["counts"].keys())
    n = len(examples)
    idf = {term: math.log((n + 1) / (freq + 1)) + 1.0 for term, freq in document_frequency.items()}

    model_examples = []
    for example in examples:
        vector = {term: (1.0 + math.log(count)) * idf[term] for term, count in example["counts"].items()}
        norm = math.sqrt(sum(weight * weight for weight in vector.values())) or 1.0
        model_examples.append({
            "id": example["id"],
            "category": example["category"],
            "query": example["query"],
            "answer": example["answer"],
            "weights": {term: round(weight / norm, 8) for term, weight in vector.items()},
        })

    artifact = {
        "name": "Ava 0.4 beta",
        "modelId": "ava-0.4-beta",
        "architecture": "local-tfidf-retriever-v1",
        "trainedAt": "reproducible-build-time",
        "trainingSources": [source.relative_to(ROOT).as_posix() for source in SOURCES],
        "trainingExamples": n,
        "excludedPlaceholderExamples": True,
        "idf": {term: round(value, 8) for term, value in sorted(idf.items())},
        "examples": model_examples,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(artifact, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Trained {artifact['name']}: {n} examples, {len(idf)} terms -> {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
