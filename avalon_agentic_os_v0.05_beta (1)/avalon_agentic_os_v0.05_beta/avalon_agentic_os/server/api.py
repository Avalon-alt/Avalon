"""
Self-hosted API server uniting Avalon's Neural Brain (avalon_frontier)
with its own Web Search & Virtual Computer (avalon_computer).
"""
import os
import time
from typing import Any, List

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from avalon_computer.agent import AvalonAgent, LocalToolExecutor, TOOL_SCHEMAS
from avalon_frontier.inference import AvalonEngine

API_KEY = os.environ.get("AVALON_API_KEY", "")
CKPT_PATH = os.environ.get("AVALON_CHECKPOINT", "./checkpoints/latest.pt")
TOK_PATH = os.environ.get("AVALON_TOKENIZER", "./data/tokenizer.json")

app = FastAPI(title="Avalon Agentic OS API", version="0.2.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

engine: AvalonEngine | None = None
executor = LocalToolExecutor()


@app.on_event("startup")
def _load():
    global engine
    if os.path.exists(CKPT_PATH) and os.path.exists(TOK_PATH):
        engine = AvalonEngine(CKPT_PATH, TOK_PATH)


def _auth(authorization: str | None = Header(default=None)):
    if API_KEY and authorization != f"Bearer {API_KEY}":
        raise HTTPException(status_code=401, detail="Unauthorized")


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatCompletionRequest(BaseModel):
    model: str = "avalon-frontier"
    messages: List[ChatMessage]
    max_tokens: int = 256
    temperature: float = 0.6


class AgentRunRequest(BaseModel):
    goal: str
    max_steps: int = 8
    max_tokens_per_step: int = 256
    temperature: float = 0.5


class DirectToolRequest(BaseModel):
    tool: str
    args: dict[str, Any] = {}


@app.get("/v1/health")
def health():
    return {
        "status": "ok",
        "brain_loaded": engine is not None,
        "preset": engine.cfg.name if engine else None,
        "computer_mode": "remote_container" if executor.remote_url else "local_workspace",
        "search_backend": "searxng" if executor.web.searxng_url else "fallback_ddg_html_lite_wikipedia",
    }


@app.get("/v1/tools")
def list_tools():
    return {"tools": TOOL_SCHEMAS}


@app.post("/v1/tools/execute", dependencies=[Depends(_auth)])
def run_direct_tool(req: DirectToolRequest):
    """Test Avalon's web search or virtual computer directly (even before training finishes)."""
    return executor.execute(req.tool, req.args)


@app.post("/v1/chat/completions", dependencies=[Depends(_auth)])
def chat_completions(req: ChatCompletionRequest):
    if engine is None:
        raise HTTPException(status_code=503, detail="Brain checkpoint/tokenizer not loaded. Train or set AVALON_CHECKPOINT & AVALON_TOKENIZER.")
    prompt = req.messages[-1].content if req.messages else ""
    out = engine.answer(prompt, max_new_tokens=req.max_tokens, temperature=req.temperature)
    return {
        "id": f"chatcmpl-avalon-{int(time.time())}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": req.model,
        "choices": [{
            "index": 0,
            "message": {"role": "assistant", "content": out["response"]},
            "finish_reason": "stop",
        }],
        "tool_result": out["tool_result"],
    }


@app.post("/v1/agent/run", dependencies=[Depends(_auth)])
def run_agent(req: AgentRunRequest):
    """Run Avalon's autonomous multi-step brain + web search + computer loop."""
    if engine is None:
        raise HTTPException(status_code=503, detail="Brain checkpoint/tokenizer not loaded.")

    def _model_fn(transcript: str) -> str:
        ids = engine.tokenizer.encode(transcript)
        out_ids = engine.model.generate(
            ids,
            max_new_tokens=req.max_tokens_per_step,
            temperature=req.temperature,
            eos_id=engine.tokenizer.eos_id,
        )
        return engine.tokenizer.decode(out_ids)

    agent = AvalonAgent(model_fn=_model_fn, executor=executor, max_steps=req.max_steps)
    return agent.run(req.goal)
