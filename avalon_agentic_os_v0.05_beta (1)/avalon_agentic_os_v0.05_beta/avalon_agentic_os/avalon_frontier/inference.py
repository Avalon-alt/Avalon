"""Self-hosted System-2 inference wrapper with MLA KV-cache & verifiable tool loop."""
import re
import torch

from .configs import ModelConfig
from .model import AvalonFrontierModel
from .tokenizer import AvalonTokenizer
from .verifiers import run_python_tests, safe_eval_math


class AvalonEngine:
    def __init__(self, checkpoint_path: str, tokenizer_path: str, device: str | None = None):
        self.device = torch.device(device or ("cuda" if torch.cuda.is_available() else "cpu"))
        self.tokenizer = AvalonTokenizer.load(tokenizer_path)
        ckpt = torch.load(checkpoint_path, map_location=self.device, weights_only=False)
        self.cfg = ModelConfig.from_dict(ckpt["config"])
        self.model = AvalonFrontierModel(self.cfg).to(self.device).eval()
        self.model.load_state_dict(ckpt["model_state"])

    def answer(self, prompt: str, max_new_tokens: int = 256, temperature: float = 0.6) -> dict:
        encoded = self.tokenizer.encode(f"<|bos|><|user|>{prompt.strip()}<|assistant|>")
        out_ids = self.model.generate(
            encoded,
            max_new_tokens=max_new_tokens,
            temperature=temperature,
            eos_id=self.tokenizer.eos_id,
        )
        raw = self.tokenizer.decode(out_ids)
        tool_result = None

        # If the model emits <|tool_call|>math: ... or <|tool_call|>python: ..., verify & execute
        call_m = re.search(r"<\|tool_call\|>\s*(math|python):\s*(.+?)(?:<\|tool_result\|>|<\|eos\|>|$)", raw, re.DOTALL | re.IGNORECASE)
        if call_m:
            kind, payload = call_m.group(1).lower(), call_m.group(2).strip()
            if kind == "math":
                try:
                    tool_result = str(safe_eval_math(payload))
                except Exception as exc:
                    tool_result = f"MathError: {exc}"
            else:
                ok, res = run_python_tests(payload, "")
                tool_result = res if ok else f"ExecutionError: {res}"

        return {"response": raw, "tool_result": tool_result}

