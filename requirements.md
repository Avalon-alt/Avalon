# Avalon — Requirements (Phase 1 MVP)

Source: the Avalon product spec and the confirmed project blueprint. This file is the persistent
product record; implementation details live in `architecture.md`.

## Product

Avalon is a quiet, agentic AI you work with through a calm web chat. It picks its own thinking
depth, searches the live web and cites every source, computes in a bounded Python workspace, and
delivers downloadable files — then closes each job with a short done-report instead of running
commentary. The default product runtime is Ava 0.05 beta: a provider-free deterministic brain
composed of offline skills, bounded tools and a local TF-IDF retrieval component over checked-in
examples. It is not a general-purpose generative reasoning model. Citation reachability can be
checked, but claims and arithmetic are not independently verified by a second model.

## Behaviors (from the spec)

1. **Quiet by default.** No running commentary. It asks a question only when a wrong guess would
   be costly or hard to undo; otherwise it makes the most reasonable call and notes the
   assumption in the result.
2. **Done-report.** When a job ends: 1–3 sentences on the outcome, where the result lives (file,
   link, folder), and one next step only if there is a real one. No step recap.
3. **Honest.** States uncertainty, cites sources, runs supported calculations locally and distinguishes reachable citations from independently verified claims.
4. **Right-sized.** A simple question gets a short reply; a big job gets a plan, a task list and
   a finished deliverable.
5. **Adjustable depth.** A router picks instant or extended reasoning; the person can override
   it per message.
6. **Verification status.** Optionally check cited URL reachability and clearly disclose that claim truth and arithmetic are not independently checked.
7. **Memory is out of scope for Phase 1** (spec roadmap Phase 3).

## Features (confirmed blueprint)

- **Quiet chat workspace** — minimal web chat; answers stream; each job ends with a 1–3 sentence
  done-report saying where the result lives.
- **Adjustable thinking depth** — router chooses instant or extended per request; manual override
  (Auto / Instant / Extended) before sending.
- **Web search with citations** — live search and page reading; inline citation markers in
  answers; a sources panel listing every cited page.
- **Python code runner** — arithmetic, statistics and code executed server-side so results are
  computed rather than guessed; output visible in the activity ledger.
- **Downloadable file outputs** — Markdown, text, CSV and JSON deliverables, each downloadable
  from the answer.
- **Verification status** — optionally checks citation URL reachability; does not claim independent validation of arithmetic or factual claims.
- **Transparent work activity** — a collapsible, quiet step log of searches, page reads and code
  runs while work happens, without narrating every move.
- **Persistent conversation history** — conversations saved in a sidebar with titles; reopen,
  continue or delete any thread.
- **Honest uncertainty and assumptions** — flags unverified or assumed points, corrects false
  premises, asks only when a wrong guess would be costly.
- **Calm controls** — depth and source-check preferences persist per browser; a running job can be
  stopped; the composer supports Enter to send and Shift+Enter for a new line.
- **Readable receipts** — citation chips jump to numbered source cards; cards show the publisher
  domain, date-bearing snippets and reachability; more than four sources collapse behind a
  summary. File chips show name and size and download with the current authenticated session.

## Pages and routes

| Route | Purpose |
| --- | --- |
| `/` | New conversation (empty state doubles as the product's front door) |
| `/c/:id` | Existing conversation |
| `/404` | Not found |

## Non-goals for this milestone

Cloud computer shell, subagents, deep-research mode, opt-in memory, image generation, 3D/game
assets, voice, installable PWA, desktop and mobile apps, and large-scale model pretraining/byte-level work.
These remain on the spec roadmap and are not simulated.

## Platform constraints

- Anonymous Supabase Auth users scope conversations; there is no user-facing account system in
  Phase 1.
- One agent run per conversation at a time.
- Text deliverables only; binary outputs are deferred.
- The Python runner has wall-clock and memory limits but no OS-level network isolation; it is
  intended for computation inside the isolated server container, not for untrusted code.
- Ava retrieval is based on a small checked-in training set; current-events answers use live search only when requested and depend on keyless sources; when providers are blocked or stale,
  Avalon says so rather than inventing developments.
- The managed database is shared between Preview and the published site.

## Ava 0.05 runtime and experimental test surface

- Normal chat identifies as `ava-0.05-beta` and uses the website's bounded TypeScript-native
  deterministic skills/tool routing plus its existing 2,621-example TF-IDF retrieval artifact.
  The uploaded Python brain's supported multi-part skill routing is ported into this normal path.
- The Python/Docker computer stack from the uploaded branch is not executed inside Vercel's Node
  runtime; only compatible, bounded deterministic behavior is integrated. Existing authentication,
  tool grants, execution limits, SSRF protection and provider-free inference remain in force.
- The branch's Frontier neural-training report is experimental: it describes a small random-init
  student trained for two epochs on six unreviewed teacher outputs, without held-out evaluation or
  an included checkpoint. It is not used by normal chat and is not evidence of general reasoning.

- `/ava-0.05-lab` is a public test route backed by the checked-in Kaggle-trained tiny character-GRU checkpoint; it remains clearly identified as experimental and does not silently replace normal Ava chat.
- It reuses the existing provider-free local skill/tool layer: deterministic supported tasks, live web search and page reading with source cards, bounded Python execution, and downloadable text/HTML files.
- Anonymous Supabase Auth is required before a lab run can invoke tools; keep prompt and generation bounds, tool limits, SSRF protections and honest failure reporting.
- Clearly disclose that the GRU was randomly initialized, trained on 2,621 Q&A examples, and has no pretrained knowledge or general-purpose reasoning/factuality guarantee. Distinguish local skill/tool/retrieval results from raw GRU output.
- Search accesses external web sources but must not call an external AI inference provider. The existing “computer” scope means the bounded Python workspace and file tools—not a remote desktop or unrestricted OS shell.
