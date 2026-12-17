import json
import re
from collections import Counter

SPECIAL_TOKENS = [
    "<|pad|>",
    "<|bos|>",
    "<|eos|>",
    "<|user|>",
    "<|assistant|>",
    "<|think|>",
    "<|/think|>",
    "<|tool_call|>",
    "<|/tool_call|>",
    "<|tool_result|>",
    "<|/tool_result|>",
]

BASE_OFFSET = 256
SPECIAL_TO_ID = {tok: BASE_OFFSET + i for i, tok in enumerate(SPECIAL_TOKENS)}
ID_TO_SPECIAL = {v: k for k, v in SPECIAL_TO_ID.items()}
FIRST_MERGE_ID = BASE_OFFSET + len(SPECIAL_TOKENS)


class AvalonTokenizer:
    """Lossless Byte-Level BPE tokenizer with System-2 reasoning & tool-use special tokens."""

    _SPLIT = re.compile(r"\s+|\w+|[^\s\w]+")
    _SPECIAL_RE = re.compile("(" + "|".join(re.escape(s) for s in SPECIAL_TOKENS) + ")")

    def __init__(self):
        self.merges: dict[tuple[int, int], int] = {}
        self.id_to_bytes: dict[int, bytes] = {i: bytes([i]) for i in range(256)}
        self.pad_id = SPECIAL_TO_ID["<|pad|>"]
        self.bos_id = SPECIAL_TO_ID["<|bos|>"]
        self.eos_id = SPECIAL_TO_ID["<|eos|>"]
        self.user_id = SPECIAL_TO_ID["<|user|>"]
        self.assistant_id = SPECIAL_TO_ID["<|assistant|>"]
        self.think_start_id = SPECIAL_TO_ID["<|think|>"]
        self.think_end_id = SPECIAL_TO_ID["<|/think|>"]
        self.tool_call_id = SPECIAL_TO_ID["<|tool_call|>"]
        self.tool_call_end_id = SPECIAL_TO_ID["<|/tool_call|>"]
        self.tool_result_id = SPECIAL_TO_ID["<|tool_result|>"]
        self.tool_result_end_id = SPECIAL_TO_ID["<|/tool_result|>"]

    @property
    def vocab_size(self) -> int:
        return FIRST_MERGE_ID + len(self.merges)

    def train(self, text: str, target_vocab_size: int = 1024, min_pair_freq: int = 2) -> None:
        num_merges = max(0, target_vocab_size - FIRST_MERGE_ID)
        freqs: Counter[tuple[int, ...]] = Counter()
        for chunk in self._SPLIT.findall(text):
            freqs[tuple(chunk.encode("utf-8"))] += 1
        self.merges = {}
        self.id_to_bytes = {i: bytes([i]) for i in range(256)}

        for step in range(num_merges):
            pairs: Counter[tuple[int, int]] = Counter()
            for seq, f in freqs.items():
                for i in range(len(seq) - 1):
                    pairs[(seq[i], seq[i + 1])] += f
            if not pairs:
                break
            best, count = pairs.most_common(1)[0]
            if count < min_pair_freq:
                break
            nid = FIRST_MERGE_ID + step
            self.merges[best] = nid
            self.id_to_bytes[nid] = self.id_to_bytes[best[0]] + self.id_to_bytes[best[1]]

            updated: Counter[tuple[int, ...]] = Counter()
            for seq, f in freqs.items():
                out, i = [], 0
                while i < len(seq):
                    if i < len(seq) - 1 and seq[i] == best[0] and seq[i + 1] == best[1]:
                        out.append(nid)
                        i += 2
                    else:
                        out.append(seq[i])
                        i += 1
                updated[tuple(out)] += f
            freqs = updated

    def _encode_plain(self, text: str) -> list[int]:
        out: list[int] = []
        for chunk in self._SPLIT.findall(text):
            ids = list(chunk.encode("utf-8"))
            while len(ids) >= 2:
                best_pair, best_rank = None, float("inf")
                for i in range(len(ids) - 1):
                    r = self.merges.get((ids[i], ids[i + 1]))
                    if r is not None and r < best_rank:
                        best_rank = r
                        best_pair = (ids[i], ids[i + 1])
                if best_pair is None:
                    break
                nxt, i = [], 0
                while i < len(ids):
                    if i < len(ids) - 1 and (ids[i], ids[i + 1]) == best_pair:
                        nxt.append(int(best_rank))
                        i += 2
                    else:
                        nxt.append(ids[i])
                        i += 1
                ids = nxt
            out.extend(ids)
        return out

    def encode(self, text: str) -> list[int]:
        parts = self._SPECIAL_RE.split(text)
        out: list[int] = []
        for part in parts:
            if not part:
                continue
            if part in SPECIAL_TO_ID:
                out.append(SPECIAL_TO_ID[part])
            else:
                out.extend(self._encode_plain(part))
        return out

    def decode(self, ids: list[int], skip_special: bool = False) -> str:
        out_chunks: list[str] = []
        byte_buf = bytearray()
        for tid in ids:
            if tid in ID_TO_SPECIAL:
                if byte_buf:
                    out_chunks.append(byte_buf.decode("utf-8", errors="replace"))
                    byte_buf.clear()
                if not skip_special:
                    out_chunks.append(ID_TO_SPECIAL[tid])
            elif tid in self.id_to_bytes:
                byte_buf.extend(self.id_to_bytes[tid])
        if byte_buf:
            out_chunks.append(byte_buf.decode("utf-8", errors="replace"))
        return "".join(out_chunks)

    def save(self, path: str) -> None:
        serial = [[a, b, nid] for (a, b), nid in sorted(self.merges.items(), key=lambda kv: kv[1])]
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"special_tokens": SPECIAL_TOKENS, "merges": serial}, f)

    @classmethod
    def load(cls, path: str) -> "AvalonTokenizer":
        tok = cls()
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        for a, b, nid in data["merges"]:
            tok.merges[(a, b)] = nid
            tok.id_to_bytes[nid] = tok.id_to_bytes[a] + tok.id_to_bytes[b]
        return tok

