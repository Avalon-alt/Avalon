import { answerWithSkills } from "./skills/index.js";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { resolve } from "node:path";

const modelPath = resolve(process.cwd(), "data/models/ava-0.05-experimental.json.gz");
const checkpoint = JSON.parse(gunzipSync(readFileSync(modelPath), { maxOutputLength: 8_000_000 }).toString("utf8")) as Checkpoint;
type Checkpoint = { vocab: Record<string, number>; config: { embedding_dim: number; hidden_dim: number; max_chars: number }; examples: number; state_dict: Record<string, number[] | number[][]> };
const s = checkpoint.state_dict;
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
function dot(row: number[], vec: number[]) { let n = 0; for (let i = 0; i < row.length; i++) n += row[i] * vec[i]; return n; }
function gruStep(token: number, h: number[]): number[] {
  const emb = (s["embedding.weight"] as number[][])[token];
  const wi = s["gru.weight_ih_l0"] as number[][], wh = s["gru.weight_hh_l0"] as number[][];
  const bi = s["gru.bias_ih_l0"] as number[], bh = s["gru.bias_hh_l0"] as number[];
  const H = checkpoint.config.hidden_dim;
  const gatesI = wi.map((row, i) => dot(row, emb) + bi[i]);
  const gatesH = wh.map((row, i) => dot(row, h) + bh[i]);
  const out = new Array<number>(H);
  for (let i = 0; i < H; i++) {
    const r = sigmoid(gatesI[i] + gatesH[i]);
    const z = sigmoid(gatesI[H + i] + gatesH[H + i]);
    const n = Math.tanh(gatesI[2 * H + i] + r * gatesH[2 * H + i]);
    out[i] = (1 - z) * n + z * h[i];
  }
  return out;
}
export function generateAva05(prompt: string): { text: string; source: "local deterministic skill" | "experimental GRU" } {
  const clean = prompt.trim().slice(0, 500);
  if (!clean) return { text: "Enter a prompt to test the experimental checkpoint.", source: "local deterministic skill" };
  const solved = answerWithSkills(clean);
  if (solved) return { text: solved.answer, source: "local deterministic skill" };
  const prefix = `Question: ${clean}\nAnswer:`.slice(-Math.max(32, checkpoint.config.max_chars - 2));
  let h = new Array<number>(checkpoint.config.hidden_dim).fill(0);
  let token = 1;
  for (const ch of prefix) { token = checkpoint.vocab[ch] ?? 0; h = gruStep(token, h); }
  let result = "";
  for (let step = 0; step < 400; step++) {
    const logits = (s["output.weight"] as number[][]).map((row, i) => dot(row, h) + (s["output.bias"] as number[])[i]);
    let best = 0; for (let i = 1; i < logits.length; i++) if (logits[i] > logits[best]) best = i;
    if (best === 2 || best === 0) break;
    const char = Object.keys(checkpoint.vocab).find(key => checkpoint.vocab[key] === best);
    if (!char) break;
    result += char;
    h = gruStep(best, h);
  }
  return { text: result.trim() || "(The checkpoint generated no visible characters.)", source: "experimental GRU" };
}
export const ava05Info = { name: "Ava 0.05 experimental", examples: checkpoint.examples, architecture: "Character-level GRU, trained from random initialization", limitations: "Tiny experimental model. No pretrained knowledge or general-purpose reasoning guarantee; output may be incorrect or incoherent." };
