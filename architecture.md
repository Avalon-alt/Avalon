# Avalon — Architecture

Avalon is a quiet, agentic AI product. This repository implements the Phase 1 MVP from the
Avalon spec: web chat, live web search with citations, a Python code runner, downloadable file
outputs, an adjustable task depth, and a source-reachability check that does not claim independent fact verification.
The product speaks in done-reports, not running commentary.

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS v4, wouter, tRPC client, Streamdown for streaming Markdown |
| Backend | Express 4, tRPC 11, SSE endpoint for agent runs |
| Database | Supabase PostgreSQL with anonymous Supabase Auth and owner-scoped RLS |
| Default runtime | Ava 0.05 beta: provider-free TypeScript deterministic skills/tool routing plus local TF-IDF retrieval; bounded multi-part skill routing ported from the uploaded brain |
| Experimental model | Lab-only Ava 0.05 character-GRU: local TypeScript inference over the checked-in experimental artifact; not used by normal chat |
| Files | Text deliverables (md, txt, csv, json, html) stored in PostgreSQL, streamed by a bearer-authenticated download route |
| Search | Keyless multi-source search: Wikipedia, Google News RSS, MDN and GitHub, with opportunistic DuckDuckGo |

Ava inference is local and makes no external model/API calls. Normal chat identifies as `ava-0.05-beta`; its retrieval component remains the legacy Ava 0.4 TF-IDF artifact, built from the checked-in seed and imported 5,000-record Q&A shard. The artifact indexes 2,621 distinct examples. Normal chat also routes deterministic skills and supported project tools, including a bounded multi-part dispatcher ported from the uploaded Python brain. The branch's Python/Docker computer stack is not run inside Vercel's Node runtime. The uploaded Frontier report describes a randomly initialized student trained for two epochs on six unreviewed teacher targets, with no held-out evaluation and no checkpoint binary; this artifact is not used by normal chat and provides no evidence of general reasoning capability. Ava 0.05 is not a general-purpose generative LLM: unsupported prompts fall back transparently. Live web search and Supabase persistence remain separate, non-inference integrations. Supabase publishable/anon credentials are configured via environment, and no service-role key is used.

## Design — Soft Terminal (confirmed blueprint)

- **Design movement**: terminal modernism, softened — the calm of a well-kept operator console,
  not hacker chrome.
- **Core principles**: graphite chrome against pale sage paper; monospace for structure and
  status, a humanist sans for prose; hairline rules instead of boxes; exactly one accent lamp.
- **Color philosophy**: muted graphite `#22272B` is the machine's voice; paper `#F7F9F6` and
  sage `#E7EDE8` keep long reading easy; deep pine `#2F4A3C` marks actions; gentle lamps —
  green `#7FB59A` (working/done), amber `#C9A46A` (verifying), clay `#A9615A` (error) — carry
  state without alarm. Signature color: lamp green `#7FB59A`.
- **Layout paradigm**: a pale sage sidebar rail (268 px) with a hairline edge; a dotted-paper
  main column capped at 768 px; the composer docks at the bottom as a graphite-edged card;
  activity reads as an indented ledger, not a chat log.
- **Signature elements**: the status lamp (a breathing 6 px dot), the numbered activity ledger
  (monospace sequence numbers, hairline rows), and citation chips (`[1]`) as tiny monospace
  superscripts that scroll to their source card.
- **Interaction philosophy**: quiet surfaces; affordances appear on hover; no spinners — a lamp
  and a verb say what is happening; toggles are segmented monospace.
- **Animation**: 280 ms ease-out; message rise of 4 px; lamp breathing at 1.8 s; caret blink at
  1.2 s steps; nothing bounces.
- **Typography**: JetBrains Mono (wordmark, labels, status, code, metadata) + Inter (prose,
  15.5 px/1.72). Micro labels are uppercase with wide tracking; the wordmark is lowercase with
  wide tracking.
- **Brand essence**: "A quiet AI that works in its own computer." Considered, calm, exact.
- **Brand voice**: understated and factual. "Ready when you are." / "Avalon is reading."
- **Wordmark & mark**: lowercase `avalon` in JetBrains Mono Medium with a blinking block caret;
  the mark is a rounded graphite tile holding a pale "A" whose crossbar is a lit lamp, with one
  green status dot.

## Data model

| Table | Purpose |
| --- | --- |
| `avalon_conversations` | id, owner_id, title, timestamps. PostgreSQL RLS limits access to `auth.uid()`. |
| `avalon_messages` | user/assistant turns, content, status, resolved depth, verifier outcome, duration, model |
| `avalon_tool_events` | the activity ledger: tool name, argument/result summaries, status, duration |
| `avalon_sources` | numbered citations per assistant message: title, URL, domain, snippet, cited flag, reachability |
| `avalon_files` | text deliverables per assistant message: filename, mime, size, content |

Foreign keys cascade deletion; child-table RLS resolves ownership through the parent conversation. Conversation and message ids are 21-char nanoids.

## Request flow

1. Supabase Auth establishes an anonymous user. `POST /api/chat/stream` (SSE) receives a bearer access token and `{conversationId?, text, depth, verifier}`.
2. The server creates or loads the conversation, stores the user message, creates a running
   assistant message, and opens an SSE stream.
3. **Router**: when depth is `auto`, Ava applies local deterministic request patterns to select
   `instant` or `extended`, with a separate heuristic fallback. A manual choice bypasses routing.
4. **Ava/tool loop**: Ava handles known deterministic behaviors and retrieves a sufficiently
   overlapping checked-in example; it can also select a supported project tool. Tool calls are
   executed, logged as `toolEvents`, and fed back to Ava for a deterministic result summary. There
   is no remote generative agent model; unsupported questions receive a transparent fallback.
5. **Source check**: when verification is enabled, cited URLs are checked for reachability. No independent model validates claim truth or arithmetic, and the UI reports this limitation.
6. Sources and files are persisted, the assistant message is marked done, and the client
   receives `message_done` plus the final message payload.

SSE events: `message_start`, `route`, `status`, `tool`, `delta`, `draft_reset`, `replace`,
`sources`, `files`, `verification`, `title`, `message_done`, `error`.

## Frontend

The client is a two-route SPA (`/` and `/c/:id`) built from small Avalon components:

- `AppShell` owns the sidebar, the conversation list query, deletion and the mobile drawer.
- `ChatShell` composes the message list, empty state, error banner and composer; it owns one
  `useChat` run at a time.
- `useChat` keeps base messages, an optimistic user message and a `LiveAssistant` draft, applies
  SSE events, handles stop/abort, and hands the persisted message back to the page.
- `MessageList` sticks to the bottom while streaming; `AssistantMessage` renders Streamdown
  Markdown, the activity ledger, file chips, the sources panel and the verification-status badge.
- `Composer` offers Auto/Instant/Extended depth, a Verify toggle, Enter to send, Shift+Enter for
  a newline, and a stop button while running.

Supabase Auth persists and refreshes the anonymous session. tRPC, SSE and downloads attach its bearer token. The server validates it with `auth.getUser(token)` and uses the same user-scoped client; no browser-controlled session key authorizes data access.
Depth and source-check preferences persist under `avalon.depth.v1` and `avalon.verifier.v1`.
`/` stays on its route while a new run streams; once the run finishes the page navigates to
`/c/:id` so the saved thread is the source of truth.

Streaming Markdown is linkified client-side with the shared `linkifyCitations` helper, so `[n]`
becomes an in-page anchor to `#source-n`; the assistant body intercepts those clicks and scrolls
to the matching card. Large source sets (more than four) collapse behind a `Sources` summary.

## Agent tools

| Tool | Behavior |
| --- | --- |
| `web_search` | Keyless multi-source search, 1–8 ranked results per call, registered as numbered sources |
| `read_url` | Fetches a public page, extracts readable text (≤ 12k chars), registers it as a source; blocks private/localhost hosts |
| `run_python` | Best-effort stdlib Python execution in a temp directory with a 20 s wall clock and memory limit; returns stdout/stderr/exit code, or a clear unavailable/error result |
| `write_file` | Saves a text deliverable (md/txt/csv/json/html) to the message and returns a content preview for verification; the UI offers a download |

Source numbering is global per assistant message and stable across tool calls, so `[3]` in the
answer always points at the same page in the sources panel.

## Legacy Ava 0.4 beta retrieval artifact

The legacy Ava 0.4 beta artifact is a local TF-IDF retrieval model trained from 2,621 indexed examples: 33 eligible seed entries and 2,588 deduplicated entries from the user-provided shard, with 1,589 vocabulary terms. The artifact stores each example's question, answer, category and normalized term weights plus corpus inverse-document-frequency values. Runtime tokenization is Unicode-aware, case-folded and stop-word filtered. Training uses logarithmic term frequency, smoothed inverse document frequency `ln((N+1)/(df+1))+1`, and L2-normalized example vectors; queries are weighted and normalized similarly, then ranked with a vector dot product (cosine-style similarity). An answer is returned only at score ≥ 0.28, with at least two shared query terms and essentially complete coverage of the question's content words by the matched example (no unmatched content word for questions of four or fewer terms, at most 15% unmatched for longer ones), so a near-miss such as "past tense of 'drive'" can no longer return the stored answer for "past tense of 'begin'". This score is a retrieval heuristic, not a calibrated probability. Ava falls back transparently when the gates fail. Before retrieval, Ava tries the deterministic skills layer described below; simple arithmetic uses a deterministic in-process evaluator; calculator and Snake requests use explicit self-contained offline HTML templates. Python is optional best-effort tooling, not part of the model. Current-information requests may invoke live search outside model inference. There is no remote model catalog, provider inference, or independent language-model verifier. The adapter streams deterministic response chunks; streaming is transport, not generative inference.

## Failure handling

- LLM/tool errors are surfaced as an SSE `error` event; the assistant message is marked `error`
  with a readable line, and the user message is preserved.
- Search runs its providers in parallel and ranks the merged results. If every provider fails,
  the tool tells the model the search was unavailable so it can answer honestly. Provider
  observations are in `docs/search-providers.md`.
- Page fetches reject non-public hosts, non-text content types, oversized bodies and timeouts.
- One run per conversation at a time; a second concurrent request is rejected with 409.
- Runs have a six-minute ceiling and step budgets (4 instant / 16 extended), after which the
  model is asked to answer with what it has.

## Security

- Supabase bearer tokens are verified via Auth. All persistence uses a publishable/anon key plus the user JWT, never `service_role`; RLS restricts parent rows to `owner_id = auth.uid()` and children through parent ownership.
- The agent has four tools only (search, page read, Python, file write) and cannot call arbitrary
  URLs except through `read_url`. Python runs as the sandbox user with wall-clock and
  address-space limits; it is not a security boundary of its own, so the server must stay in the
  platform's isolated container and must not hold unrelated secrets.
- `read_url` refuses localhost/private networks (SSRF guard).
- Uploaded content is rendered as Markdown through Streamdown's hardened renderer.
- No secrets reach the browser bundle.

## Testing

- Unit tests (vitest, 145 passing across 13 files): local retrieval including imported-shard and
  numeric near-match regressions, Ava 0.05 identity and bounded multi-part routing, deterministic
  arithmetic/date/routing, Python and file-tool result handling, citations, search, Supabase
  scoping, and source/file handling.
- Production smoke checks should exercise `/`, `/api/health`, and `/api/platform/config.js` on
  both the direct deployment URL and production alias. These do not verify authenticated chat;
  that requires a valid session and correctly configured authentication secrets.
- `pnpm check`, `pnpm test` and `pnpm build` are the required pre-checkpoint gates.

## Scope boundaries (Phase 1)

Included: chat, search with citations, code runner, text files, depth control, source reachability checks,
activity ledger, conversation history. Deferred per the spec roadmap: cloud computer shell,
subagents, deep research mode, memory, image/3D generation, installable web app, desktop and
mobile clients, and byte-level/latent-reasoning model research.

## Supabase deployment prerequisites

Apply `supabase/migrations/20261213000100_avalon_conversations.sql` to the target project's
PostgreSQL database before serving traffic. Enable **Anonymous Sign-ins** in Supabase Auth. Configure
`SUPABASE_URL` and `SUPABASE_ANON_KEY` (or `SUPABASE_PUBLISHABLE_KEY`) in the server environment,
and `VITE_SUPABASE_URL` plus `VITE_SUPABASE_ANON_KEY` in the frontend build environment. The
publishable/anon key is public configuration; do not configure or expose a service-role key. The
server and frontend need the same project URL/key. Existing MySQL conversation data is not migrated
by this additive migration; prior local browser session keys do not transfer into Supabase Auth.


## Ava skills layer (offline, deterministic)

`server/avalon/skills/` is a set of rule-based solvers that run before retrieval. Each returns `null` when a request is outside its competence, so Ava falls through to retrieval and then to the honest fallback instead of guessing. Nothing here calls a model or any network service.

| Skill | What it does |
|---|---|
| `frac.ts`, `calc.ts`, `math.ts` | Exact bigint rational arithmetic; expression evaluator with word operators (`times`, `divided by`, `mod`, `squared`, `square root of`) and functions; median/mean/mode/range, percentage change, compound interest, 2×2/3×3 determinants, linear and quadratic equations, polynomial derivatives and definite integrals, fraction arithmetic, probability, sequences (arithmetic, geometric, quadratic, Fibonacci-like), gcd/lcm/primes/factorials, base conversion, unit and temperature conversion. Division by zero is reported as undefined. |
| `comprehension.ts` | Structured passage questions and quantity word problems (gave/found/ate/bought…), tracked exactly. Unparseable stories return `null`. |
| `english.ts`, `lexicon.ts` | Hand-written lexicon (definitions, synonyms, opposites, irregular plurals and verbs) plus plural/past-tense rules, grammar-correction rules, and homophone choice from context. Ambiguous pairs (lose/loose, affect/effect, …) are only answered on a clear cue. Unknown words are not invented. |
| `coding.ts` | Library of ~50 Python functions rewritten to the caller's function and parameter names; list requests are never answered with scalar templates; other languages are declined. "What does this program print?" is **executed in the existing Python sandbox tool** rather than guessed. Visual-pattern completion. |

These skills are breadth-limited by design: the lexicon and function library are hand-written, not learned, and Ava remains a provider-free deterministic system with a small retrieval component, not a general-purpose LLM. The `brain05.ts` dispatcher ports the uploaded branch's multi-part request splitting only when every part is covered by an existing deterministic skill; mixed or unsupported requests fall through without partial guesses.

## Evaluation

`pnpm eval:ava` scores Ava offline through its real tool loop (including Python execution).

- `data/eval/heldout.jsonl`: fresh template draws (new numbers, names, wording) with gold computed by `scripts/eval/reference.py`, or by executable tests for code. Questions that appear in the training data are excluded. Regenerate with `pnpm eval:gen` (deterministic by seed). The reference formulas reproduce all 1,271 matching shard answers and the passage rules all 1,071 matching comprehension answers.
- `data/eval/robustness.jsonl`: hand-written natural paraphrases plus abstention probes (questions Ava must decline, not bluff).
- `data/eval/fresh.jsonl`: prompts written after tuning as an untuned probe; first-contact score was 41/45 before fixes.

On the held-out set, retrieval-only Ava 0.4 beta scored 24.4% (169/692); with the skills layer all suites pass. Read these numbers as coverage of Ava's supported task families, not general intelligence: the benchmark was authored alongside the solvers.

## Ava 0.05 public test route

`/ava-0.05-lab` calls `avalon.ava05.generate` using a Supabase anonymous session. The server loads a compressed JSON export of the Kaggle `.pt` state dict and executes PyTorch-compatible single-layer GRU inference locally in TypeScript (embedding → reset/update/new gates → linear vocabulary logits → greedy character decoding). Supported deterministic skills run first. Otherwise, the local deterministic tool router can use the project's keyless live web search and safe public-page reading, bounded Python execution, and downloadable text/HTML outputs. Search results and read pages are returned with numbered source cards. Tool planning and summaries use in-repository deterministic logic; no model or inference provider is called.

Prompts outside skill/tool coverage in this separate lab still reach the experimental GRU and are explicitly labeled unverified. It was randomly initialized and trained on 2,621 Q&A pairs, has no pretrained knowledge, and is not a general-purpose reasoning model. The “computer” capability means the existing bounded Python workspace and file tools, not a remote desktop or unrestricted shell. Normal chat uses the Ava 0.05 deterministic runtime described above; it does not call this lab GRU.
