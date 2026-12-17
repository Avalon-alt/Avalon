"""Verifiable execution rewards for RLVR / GRPO post-training and System-2 inference."""
import ast
import math
import operator
import os
import re
import subprocess
import sys
import tempfile

_SAFE_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}
_SAFE_FUNCS = {
    "sqrt": math.sqrt, "sin": math.sin, "cos": math.cos, "tan": math.tan,
    "log": math.log, "log10": math.log10, "exp": math.exp, "abs": abs,
    "round": round, "factorial": math.factorial, "pi": math.pi, "e": math.e,
}


def _eval_node(node) -> float:
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return float(node.value)
    if isinstance(node, ast.Name) and node.id in _SAFE_FUNCS and isinstance(_SAFE_FUNCS[node.id], (int, float)):
        return float(_SAFE_FUNCS[node.id])
    if isinstance(node, ast.BinOp) and type(node.op) in _SAFE_OPS:
        return _SAFE_OPS[type(node.op)](_eval_node(node.left), _eval_node(node.right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _SAFE_OPS:
        return _SAFE_OPS[type(node.op)](_eval_node(node.operand))
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _SAFE_FUNCS:
        fn = _SAFE_FUNCS[node.func.id]
        if callable(fn) and not node.keywords:
            return float(fn(*[_eval_node(a) for a in node.args]))
    raise ValueError("Unsupported math expression")


def safe_eval_math(expr: str) -> float:
    cleaned = expr.strip().replace("^", "**")
    return _eval_node(ast.parse(cleaned, mode="eval").body)


def run_python_tests(code: str, tests: str, timeout: int = 4) -> tuple[bool, str]:
    full = f"{code}\n\n{tests}\n"
    try:
        ast.parse(full)
    except SyntaxError as exc:
        return False, f"SyntaxError: {exc.msg} (line {exc.lineno})"

    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False, encoding="utf-8") as tmp:
            tmp.write(full)
            tmp_path = tmp.name
        proc = subprocess.run([sys.executable, tmp_path], capture_output=True, text=True, timeout=timeout)
        if proc.returncode == 0:
            return True, proc.stdout.strip() or "PASS"
        return False, proc.stderr.strip() or f"Exit {proc.returncode}"
    except subprocess.TimeoutExpired:
        return False, "TIMEOUT"
    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.remove(tmp_path)


def extract_answer_tag(text: str) -> str | None:
    m = re.search(r"<answer>\s*(.*?)\s*</answer>", text, re.DOTALL | re.IGNORECASE)
    if m:
        return m.group(1).strip()
    nums = re.findall(r"-?\d+(?:\.\d+)?", text)
    return nums[-1] if nums else None


def score_reasoning_completion(completion: str, task: dict) -> float:
    """
    Deterministic verifiable reward for GRPO / RLVR:
      - +0.2 format bonus if completion wraps reasoning in <|think|>...<|/think|>
      - +1.0 if final answer matches ground-truth math or passes Python unit tests
      -  0.0 otherwise
    """
    reward = 0.0
    if "<|think|>" in completion and "<|/think|>" in completion:
        reward += 0.2

    kind = task.get("type", "math")
    if kind == "math":
        pred_raw = extract_answer_tag(completion)
        if pred_raw is not None:
            try:
                pred = float(pred_raw.replace(",", ""))
                expected = float(task["answer"])
                if abs(pred - expected) <= 1e-4:
                    reward += 1.0
            except ValueError:
                pass
    elif kind == "code":
        code_m = re.search(r"```(?:python)?\s*(.*?)```", completion, re.DOTALL | re.IGNORECASE)
        code = code_m.group(1).strip() if code_m else completion.strip()
        ok, _ = run_python_tests(code, task["tests"], timeout=task.get("timeout", 4))
        if ok:
            reward += 1.0
    return reward

