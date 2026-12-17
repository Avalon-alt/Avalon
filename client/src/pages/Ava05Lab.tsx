import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";

type LabFile = { filename: string; mime: string; size: number; content: string };
type LabSource = { idx: number; title: string; url: string; domain: string; snippet: string; cited: boolean };
type LabResult = {
  text: string;
  source: "local deterministic skill" | "local deterministic answer" | "local tools" | "experimental GRU";
  sources: LabSource[];
  files: LabFile[];
  activity: string[];
};

const sourceLabels: Record<LabResult["source"], string> = {
  "local deterministic skill": "Local deterministic skill · exact for supported task",
  "local deterministic answer": "Local deterministic answer · retrieval/rule-based",
  "local tools": "Local tools · provider-free tool router",
  "experimental GRU": "Raw model output · unverified",
};

function download(file: LabFile) {
  const url = URL.createObjectURL(new Blob([file.content], { type: `${file.mime};charset=utf-8` }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function Ava05Lab() {
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<LabResult | null>(null);
  const info = trpc.avalon.ava05.info.useQuery();
  const generate = trpc.avalon.ava05.generate.useMutation({ onSuccess: value => setResult(value) });

  return <main className="min-h-screen bg-paper px-5 py-10 text-graphite"><div className="mx-auto max-w-3xl space-y-6">
    <Link href="/" className="text-sm text-pine underline">← Back to Ava 0.05 chat</Link>
    <header><p className="eyebrow">Public model test</p><h1 className="mt-2 text-3xl font-semibold">Ava 0.05</h1></header>
    <aside className="rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm">
      <strong>Experimental model—not general-purpose Ava.</strong>
      <p className="mt-1">The local character-level GRU was randomly initialized and trained on {info.data?.examples?.toLocaleString() ?? "2,621"} Q&amp;A pairs. Ava 0.05 first tries its offline skills and can use Avalon’s existing local tool router for web search, reading public pages, bounded Python execution and downloadable files. Unmatched prompts fall back to raw GRU text, which may be wrong or incoherent.</p>
      <p className="mt-2">No external AI inference provider is used. Web search makes external web requests. “Computer” here means the restricted Python workspace and file tools—not a remote desktop or unrestricted OS shell. Tool use requires an anonymous browser session.</p>
    </aside>
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); setResult(null); generate.mutate({ prompt }); }}>
      <label htmlFor="prompt" className="block font-medium">Try a question or task</label>
      <textarea id="prompt" className="w-full rounded-lg border bg-white p-3" rows={4} maxLength={500} value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="Try: What countries are in Africa? Or: search the web for today's weather." />
      <button disabled={!prompt.trim() || generate.isPending} className="rounded-lg bg-pine px-4 py-2 text-white disabled:opacity-50">{generate.isPending ? "Working…" : "Run Ava 0.05"}</button>
    </form>
    {generate.error && <p role="alert" className="text-red-700">{generate.error.message}</p>}
    {result && <section className="space-y-4">
      {result.activity.length > 0 && <div className="rounded-xl border bg-white p-4"><h2 className="eyebrow">Activity</h2><ol className="mt-2 list-inside list-decimal space-y-1 text-sm">{result.activity.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ol></div>}
      <article className="rounded-xl border bg-white p-4"><h2 className="eyebrow">{sourceLabels[result.source]}</h2><pre className="mt-3 whitespace-pre-wrap font-sans">{result.text}</pre></article>
      {result.sources.length > 0 && <section className="rounded-xl border bg-white p-4"><h2 className="eyebrow">Sources</h2><ol className="mt-3 space-y-3">{result.sources.map(source => <li key={source.idx} className="border-t pt-3 first:border-0 first:pt-0"><a className="font-medium text-pine underline" href={source.url} target="_blank" rel="noreferrer">[{source.idx}] {source.title}</a><p className="mt-1 text-xs text-muted-foreground">{source.domain}{source.cited ? " · cited" : " · reference"}</p>{source.snippet && <p className="mt-1 text-sm">{source.snippet}</p>}</li>)}</ol></section>}
      {result.files.length > 0 && <section className="rounded-xl border bg-white p-4"><h2 className="eyebrow">Files</h2><ul className="mt-2 space-y-2">{result.files.map(file => <li key={file.filename} className="flex items-center justify-between gap-3"><span>{file.filename} · {Math.ceil(file.size / 1024)} KB</span><button type="button" onClick={() => download(file)} className="rounded border px-3 py-1 text-sm text-pine">Download</button></li>)}</ul></section>}
    </section>}
    <p className="text-xs text-muted-foreground">Provider-free inference; supported outputs come from local rules/tools. This lab's GRU remains experimental and is not used in normal Ava 0.05 chat, which uses the deterministic brain and local retrieval component.</p>
  </div></main>;
}
