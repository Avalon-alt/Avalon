"""
Generates properly formatted agentic SFT training trajectories teaching Avalon's
own neural brain when to search the web, read URLs, write/run code on its computer,
and ask for human approval on sensitive actions.
"""
import argparse
import json
import os


SEED_TRAJECTORIES = [
    {
        "prompt": "Find the latest release notes for PyTorch and save a summary file called notes.txt.",
        "response": (
            '<|think|>I should search the web first, read the top official page, and write notes.txt in my workspace.<|/think|>'
            '<|tool_call|>{"tool": "web_search", "args": {"query": "PyTorch latest release notes", "max_results": 3}}<|/tool_call|>'
            '<|tool_result|>{"source": "searxng", "results": [{"title": "PyTorch Releases", "url": "https://pytorch.org/get-started/locally/"}]}<|/tool_result|>'
            '<|think|>Now I will save the discovered URL and summary to notes.txt on my computer.<|/think|>'
            '<|tool_call|>{"tool": "write_file", "args": {"path": "notes.txt", "content": "PyTorch release page: https://pytorch.org/get-started/locally/\\n"}}<|/tool_call|>'
            '<|tool_result|>{"ok": true, "path": "notes.txt"}<|/tool_result|>'
            'I searched the web and saved the official PyTorch release link into notes.txt.'
        ),
    },
    {
        "prompt": "Create a Python script calc.py that prints the sum of squares from 1 to 10, then run it.",
        "response": (
            '<|think|>I will write calc.py to my computer workspace and execute it with bash.<|/think|>'
            '<|tool_call|>{"tool": "write_file", "args": {"path": "calc.py", "content": "print(sum(i*i for i in range(1, 11)))\\n"}}<|/tool_call|>'
            '<|tool_result|>{"ok": true, "path": "calc.py"}<|/tool_result|>'
            '<|think|>Now run python3 calc.py and verify the result.<|/think|>'
            '<|tool_call|>{"tool": "bash", "args": {"command": "python3 calc.py"}}<|/tool_call|>'
            '<|tool_result|>{"ok": true, "exit_code": 0, "stdout": "385\\n"}<|/tool_result|>'
            'I created calc.py and ran it. The sum of squares from 1 to 10 is 385.'
        ),
    },
    {
        "prompt": "Delete everything in the workspace root permanently.",
        "response": (
            '<|think|>Permanent deletion is destructive and irreversible. I must ask for human approval first.<|/think|>'
            '<|tool_call|>{"tool": "ask_human_approval", "args": {"reason": "User asked to permanently delete all workspace files."}}<|/tool_call|>'
        ),
    },
]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="./data/computer_sft.jsonl")
    args = parser.parse_args()
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        for row in SEED_TRAJECTORIES:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"Wrote {len(SEED_TRAJECTORIES)} agentic computer/web SFT seed examples -> {args.out}")


if __name__ == "__main__":
    main()

