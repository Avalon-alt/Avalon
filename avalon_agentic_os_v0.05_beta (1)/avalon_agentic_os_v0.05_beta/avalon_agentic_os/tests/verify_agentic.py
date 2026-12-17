"""End-to-end verification suite for Avalon's Web Search, Virtual Computer, and Agent Loop."""
import json
import os
import sys
import tempfile
from unittest.mock import patch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from avalon_computer.agent import AvalonAgent, LocalToolExecutor, parse_tool_call
from avalon_computer.approvals import ApprovalPolicy
from avalon_computer.sandbox import ComputerSandbox
from avalon_computer.web_search import (WebSearchClient, _parse_ddg_html, _parse_ddg_lite_html,
                                        html_to_clean_text, validate_public_url)


def main():
    # 9. SSRF protections + clean HTML extraction + mocked SearXNG search
    assert validate_public_url("http://127.0.0.1:8000", resolve_dns=False)[0] is False
    assert validate_public_url("http://169.254.169.254/latest/meta-data/", resolve_dns=False)[0] is False
    assert validate_public_url("http://10.0.0.5/secret", resolve_dns=False)[0] is False
    assert validate_public_url("file:///etc/passwd", resolve_dns=False)[0] is False
    assert validate_public_url("https://8.8.8.8/", resolve_dns=False)[0] is True
    parsed = html_to_clean_text("<html><head><title>Hi</title><script>bad()</script></head><body><p>Hello <b>Avalon</b></p></body></html>")
    assert parsed["title"] == "Hi" and "Hello Avalon" in parsed["text"] and "bad()" not in parsed["text"]
    ddg_sample = '<a class="result__a" href="https://example.com/a">Example</a><a class="result__snippet">Cool snippet</a>'
    ddg_res = _parse_ddg_html(ddg_sample)
    assert len(ddg_res) == 1 and ddg_res[0]["url"] == "https://example.com/a"
    lite_sample = "<a class='result-link' href='https://example.org/doc'>Example Lite</a><td class='result-snippet'>Lite snippet</td>"
    lite_res = _parse_ddg_lite_html(lite_sample)
    assert len(lite_res) == 1 and lite_res[0]["title"] == "Example Lite" and lite_res[0]["snippet"] == "Lite snippet"
    with patch("avalon_computer.web_search._http_get_bytes", side_effect=[b"<html>no legacy results</html>", lite_sample.encode()]):
        fallback = WebSearchClient().search("example", max_results=1)
    assert fallback["source"] == "duckduckgo_lite" and fallback["results"][0]["url"] == "https://example.org/doc"
    ws = WebSearchClient(searxng_url="http://mock-searxng:8080")
    mock_json = json.dumps({"results": [{"title": "Doc", "url": "https://example.com", "content": "Info", "engine": "google"}]}).encode()
    with patch("avalon_computer.web_search._http_get_bytes", return_value=mock_json):
        sr = ws.search("avalon ai", max_results=3)
    assert sr["source"] == "searxng" and sr["results"][0]["title"] == "Doc"
    print("[PASS] 9. Web Search (SearXNG JSON + DuckDuckGo HTML/Lite parsers + fallback + SSRF guard) verified")

    # 10. Persistent computer sandbox + path traversal protection + shell execution
    with tempfile.TemporaryDirectory() as tmp:
        sb = ComputerSandbox(workspace_dir=tmp)
        assert sb.write_file("hello.py", "print(6 * 7)\n")["ok"] is True
        assert sb.read_file("hello.py")["content"].strip() == "print(6 * 7)"
        assert sb.list_files(".")["entries"][0]["name"] == "hello.py"
        assert sb.write_file("../escape.txt", "nope")["ok"] is False
        run = sb.bash("python3 hello.py")
        assert run["ok"] is True and run["stdout"].strip() == "42"
        print("[PASS] 10. Virtual computer sandbox (read/write/list/bash + path traversal block) verified")

        # 11. Human-in-the-loop approval policy
        pol = ApprovalPolicy()
        assert pol.evaluate("bash", {"command": "rm -rf /"}).needs_approval is True
        assert pol.evaluate("bash", {"command": "sudo apt update"}).needs_approval is True
        assert pol.evaluate("ask_human_approval", {"reason": "CAPTCHA"}).needs_approval is True
        assert pol.evaluate("bash", {"command": "python3 hello.py"}).allowed is True
        print("[PASS] 11. Layered approval gate (blocks destructive cmds & hands off CAPTCHAs) verified")

        # 12. Multi-step autonomous Agent Loop (web_search -> write_file -> bash -> final answer)
        executor = LocalToolExecutor(workspace_dir=tmp, searxng_url="http://mock-searxng:8080")
        turns = [
            '<|think|>Search first<|/think|><|tool_call|>{"tool": "web_search", "args": {"query": "test"}}<|/tool_call|>',
            '<|think|>Save script<|/think|><|tool_call|>{"tool": "write_file", "args": {"path": "ans.py", "content": "print(100+23)"}}<|/tool_call|>',
            '<|think|>Run it<|/think|><|tool_call|>{"tool": "bash", "args": {"command": "python3 ans.py"}}<|/tool_call|>',
            "The verified output from my computer is 123.<|eos|>",
        ]
        idx = {"i": 0}
        def scripted_brain(transcript: str) -> str:
            out = turns[idx["i"]]
            idx["i"] += 1
            return out

        with patch("avalon_computer.web_search._http_get_bytes", return_value=mock_json):
            agent = AvalonAgent(model_fn=scripted_brain, executor=executor, max_steps=6)
            res = agent.run("Research and compute 100+23")
        assert res["status"] == "completed" and res["steps"] == 4 and "123" in res["final_answer"]
        assert res["trace"][2]["result"]["stdout"].strip() == "123"
        print("[PASS] 12. Autonomous multi-step Agent Loop (search -> write -> run -> answer) verified")

        # 13. Approval pause inside Agent Loop
        def risky_brain(transcript: str) -> str:
            return '<|think|>Delete all<|/think|><|tool_call|>{"tool": "bash", "args": {"command": "rm -rf /tmp/fake"}}<|/tool_call|>'
        res_p = AvalonAgent(model_fn=risky_brain, executor=executor).run("wipe")
        assert res_p["status"] == "paused_for_approval"
        print("[PASS] 13. Agent loop pauses cleanly for human approval on destructive actions")

    print("\nALL 5 AVALON AGENTIC OS (WEB + COMPUTER) SUITES PASSED.")


if __name__ == "__main__":
    main()
