import { lazy, Suspense, useEffect, useState } from "react";
import type { MessageView } from "@shared/avalon";
import { DEPTH_LABELS } from "@shared/avalon";
import { linkifyCitations } from "@shared/citations";
import { formatDuration } from "@/lib/format";
import type { LiveAssistant } from "@/hooks/useChat";
import { cn } from "@/lib/utils";
import { ActivityLog } from "./ActivityLog";
import { FileList } from "./FileList";
import { SourcesList } from "./SourcesList";
import { VerifierBadge } from "./VerifierBadge";

// If the chunk cannot be fetched (offline, or replaced by a newer deploy), show the raw text.
const Markdown = lazy(() =>
  import("./Markdown").catch(() => ({ default: ({ content }: { content: string }) => <PlainText content={content} /> })),
);

function PlainText({ content }: { content: string }) {
  return <p className="whitespace-pre-wrap">{content}</p>;
}

type AssistantMessageProps = {
  message: MessageView | LiveAssistant;
  live?: boolean;
};

function useElapsed(startedAt: number, running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  return running ? now - startedAt : 0;
}

export function AssistantMessage({ message, live = false }: AssistantMessageProps) {
  const startedAt = new Date(message.createdAt).getTime();
  const running = message.status === "running";
  const elapsed = useElapsed(startedAt, running);
  const statusLabel = "statusLabel" in message ? message.statusLabel : null;
  const routeSource = "routeSource" in message ? message.routeSource : null;

  const handleBodyClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#source-"]');
    if (!anchor) return;
    event.preventDefault();
    const target = document.getElementById(anchor.getAttribute("href")!.slice(1));
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.animate(
      [
        { boxShadow: "0 0 0 2px rgba(127,181,154,0.55)" },
        { boxShadow: "0 0 0 2px rgba(127,181,154,0)" },
      ],
      { duration: 1400, easing: "ease-out" },
    );
  };

  const content = linkifyCitations(message.content, message.sources.length);
  const empty = message.content.trim().length === 0;

  return (
    <article className="animate-rise">
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={running ? "lamp lamp-amber lamp-live" : "lamp"} />
          <span className="font-display text-[10px] uppercase tracking-[0.16em] text-graphite/70">Avalon</span>
          {message.depth ? (
            <span
              className="rounded-sm border border-line/70 bg-paper px-1.5 py-0.5 font-display text-[9px] uppercase tracking-[0.1em] text-muted-foreground"
              title={routeSource === "router" ? "Depth chosen by the router" : "Depth chosen for this run"}
            >
              {DEPTH_LABELS[message.depth]}
              {routeSource === "router" ? " · auto" : ""}
            </span>
          ) : null}
        </div>
        {running ? (
          <span className="flex items-center gap-1.5 font-display text-[9.5px] uppercase tracking-[0.12em] text-amber">
            <span className="lamp lamp-amber lamp-live" />
            {statusLabel ?? "Working"}
            {elapsed > 0 ? (
              <span className="text-muted-foreground/60">· {Math.max(1, Math.round(elapsed / 1000))}s</span>
            ) : null}
          </span>
        ) : null}
      </header>

      {empty && running ? (
        <div className="flex items-center gap-2 py-1">
          <span className="font-display text-[12px] text-muted-foreground">{statusLabel ?? "Thinking"}</span>
          <span className="flex gap-1">
            <span className="h-1 w-1 animate-pulse rounded-full bg-amber [animation-delay:0ms]" />
            <span className="h-1 w-1 animate-pulse rounded-full bg-amber [animation-delay:150ms]" />
            <span className="h-1 w-1 animate-pulse rounded-full bg-amber [animation-delay:300ms]" />
          </span>
        </div>
      ) : null}

      {!empty ? (
        <div className="avalon-prose" onClick={handleBodyClick}>
          <Suspense fallback={<PlainText content={content} />}>
            <Markdown content={content} />
          </Suspense>
        </div>
      ) : null}

      {message.status === "error" && empty ? (
        <p className="text-[13px] leading-relaxed text-clay">This run ended before an answer was finished.</p>
      ) : null}

      <ActivityLog
        events={message.events}
        running={running}
        statusLabel={statusLabel ?? undefined}
        className={empty ? "mt-3" : "mt-4"}
      />

      <FileList files={message.files} />
      <SourcesList sources={message.sources} />

      {!running ? (
        <footer className="mt-3 flex flex-wrap items-center gap-3 border-t border-line/60 pt-2">
          <VerifierBadge status={message.verificationStatus} issues={message.verificationIssues} />
          {message.durationMs ? (
            <span className="font-display text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/60">
              {formatDuration(message.durationMs)}
            </span>
          ) : null}
          {message.model ? (
            <span className="ml-auto font-display text-[9px] uppercase tracking-[0.1em] text-muted-foreground/40">
              {message.model}
            </span>
          ) : null}
        </footer>
      ) : null}
    </article>
  );
}

export function AssistantMessageSkeleton() {
  return (
    <div className={cn("animate-pulse space-y-3")}> 
      <div className="h-3 w-24 rounded bg-sage" />
      <div className="h-3 w-full max-w-lg rounded bg-sage/80" />
      <div className="h-3 w-4/5 max-w-md rounded bg-sage/70" />
    </div>
  );
}
