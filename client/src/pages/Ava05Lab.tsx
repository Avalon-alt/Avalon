import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";

export default function Ava05Lab() {
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [answerSource, setAnswerSource] = useState("");
  const info = trpc.avalon.ava05.info.useQuery();
  const generate = trpc.avalon.ava05.generate.useMutation({ onSuccess: result => { setAnswer(result.text); setAnswerSource(result.source); } });
  return <main className="min-h-screen bg-paper px-5 py-10 text-graphite"><div className="mx-auto max-w-3xl space-y-6">
    <Link href="/" className="text-sm text-pine underline">← Back to Ava 0.4</Link>
    <header><p className="eyebrow">Isolated model experiment</p><h1 className="mt-2 text-3xl font-semibold">Ava 0.05 lab</h1></header>
    <aside className="rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm"><strong>Experimental checkpoint—not production Ava.</strong><p className="mt-1">Supported arithmetic, comprehension, English, coding, and pattern questions use local deterministic skills; other prompts are sent to the tiny character-level GRU, which started from random weights and learned from {info.data?.examples?.toLocaleString() ?? "2,621"} Q&amp;A pairs. It has no pretrained knowledge and is not a general-purpose reasoning model. Expect incoherent or incorrect output.</p></aside>
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); setAnswer(""); setAnswerSource(""); generate.mutate({ prompt }); }}><label htmlFor="prompt" className="block font-medium">Prompt</label><textarea id="prompt" className="w-full rounded-lg border bg-white p-3" rows={4} maxLength={500} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Try a short question…"/><button disabled={!prompt.trim() || generate.isPending} className="rounded-lg bg-pine px-4 py-2 text-white disabled:opacity-50">{generate.isPending ? "Generating…" : "Generate with Ava 0.05"}</button></form>
    {generate.error && <p role="alert" className="text-red-700">{generate.error.message}</p>}{answer && <section className="rounded-xl border bg-white p-4"><h2 className="eyebrow">{answerSource === "experimental GRU" ? "Raw model output · unverified" : "Local deterministic skill · exact for supported task"}</h2><pre className="mt-3 whitespace-pre-wrap font-sans">{answer}</pre></section>}
    <p className="text-xs text-muted-foreground">Provider-free, local solver + model experiment. Solver results and raw GRU text are labeled separately. Normal chat remains Ava 0.4.</p>
  </div></main>;
}
