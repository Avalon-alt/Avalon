import { ExternalLink } from "lucide-react";
import type { SourceView } from "@shared/avalon";
import { cn } from "@/lib/utils";

type SourcesListProps = {
  sources: SourceView[];
  className?: string;
};

function reachability(source: SourceView) {
  if (source.reachable === null) return { className: "bg-muted-foreground/30", label: "Not checked" };
  if (source.reachable) return { className: "bg-lamp", label: "Reachable" };
  return { className: "bg-clay", label: "Could not be reached" };
}

export function SourcesList({ sources, className }: SourcesListProps) {
  if (sources.length === 0) return null;
  const cited = sources.filter(source => source.cited).length;
  const collapsible = sources.length > 4;
  const defaultOpen = !collapsible || cited > 0;

  return (
    <details className={cn("group mt-4", className)} open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 rounded px-0.5 py-0.5 [&::-webkit-details-marker]:hidden">
        <h3 className="eyebrow flex items-center gap-1.5">
          Sources
          {collapsible ? (
            <span className="font-display text-[9px] normal-case tracking-normal text-muted-foreground/50 group-open:hidden">
              (show)
            </span>
          ) : null}
        </h3>
        <span className="font-display text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/60">
          {sources.length} found · {cited} cited
        </span>
      </summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {sources.map(source => {
          const reach = reachability(source);
          return (
            <a
              key={source.idx}
              id={`source-${source.idx}`}
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className={cn(
                "group flex scroll-mt-24 flex-col rounded-lg border bg-card/80 p-3 transition-colors hover:border-pine/30 hover:bg-card",
                source.cited ? "border-line" : "border-line/60 opacity-75 hover:opacity-100",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-display text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-sm bg-sage px-1 font-display text-[9px] text-pine">
                    {source.idx}
                  </span>
                  <span className="truncate">{source.domain || "source"}</span>
                  <span className={cn("h-1.5 w-1.5 rounded-full", reach.className)} title={reach.label} />
                </span>
                <ExternalLink
                  className="h-3 w-3 shrink-0 text-muted-foreground/40 transition-colors group-hover:text-pine"
                  strokeWidth={1.6}
                />
              </div>
              <span className="mt-1.5 line-clamp-2 text-[12.5px] font-medium leading-snug text-graphite">
                {source.title}
              </span>
              {source.snippet ? (
                <span className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                  {source.snippet}
                </span>
              ) : null}
            </a>
          );
        })}
      </div>
    </details>
  );
}
