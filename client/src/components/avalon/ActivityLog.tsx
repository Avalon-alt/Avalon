import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ToolEventView } from "@shared/avalon";
import { TOOL_LABELS } from "@shared/avalon";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

type ActivityLogProps = {
  events: ToolEventView[];
  running: boolean;
  statusLabel?: string;
  className?: string;
};

function statusLamp(status: ToolEventView["status"]) {
  if (status === "running") return "lamp lamp-amber lamp-live";
  if (status === "error") return "lamp lamp-clay";
  return "lamp";
}

export function ActivityLog({ events, running, statusLabel, className }: ActivityLogProps) {
  const [open, setOpen] = useState(running);

  useEffect(() => {
    setOpen(running);
  }, [running]);

  if (events.length === 0) return null;

  const steps = events.length;
  const label = running ? statusLabel ?? "Working" : `Activity · ${steps} ${steps === 1 ? "step" : "steps"}`;

  return (
    <div className={cn("overflow-hidden rounded-lg border border-line/80 bg-sage/35", className)}>
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-sage/50"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2">
          <span className={running ? "lamp lamp-amber lamp-live" : "lamp"} />
          <span className="font-display text-[10px] uppercase tracking-[0.14em] text-graphite/80">{label}</span>
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.6} />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.6} />
        )}
      </button>

      {open ? (
        <ol className="border-t border-line/70 px-3 py-1.5">
          {events.map(event => (
            <li
              key={event.id}
              className="flex items-start gap-2.5 border-b border-line/50 py-2 last:border-b-0"
            >
              <span className="mt-0.5 w-5 shrink-0 font-display text-[9.5px] tabular-nums text-muted-foreground/60">
                {String(event.seq).padStart(2, "0")}
              </span>
              <span className={cn("mt-1.5", statusLamp(event.status), event.status === "running" && "lamp-live")} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-display text-[11px] tracking-wide text-graphite">
                    {TOOL_LABELS[event.name] ?? event.name}
                  </span>
                  <span className="shrink-0 font-display text-[9.5px] tabular-nums text-muted-foreground/60">
                    {event.status === "running" ? "working…" : formatDuration(event.durationMs)}
                  </span>
                </div>
                {event.argsSummary ? (
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                    {event.argsSummary}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
