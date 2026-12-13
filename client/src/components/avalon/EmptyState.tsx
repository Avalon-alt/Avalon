import { ArrowUpRight, FileText, Search, Terminal } from "lucide-react";
import { BrandMark } from "./BrandMark";

type Suggestion = {
  index: string;
  icon: typeof Search;
  title: string;
  body: string;
  prompt: string;
};

const SUGGESTIONS: Suggestion[] = [
  {
    index: "01",
    icon: Search,
    title: "Research the present",
    body: "Live search, cited sources, one clear answer.",
    prompt: "What changed in AI this week? Give me the five most important developments, with sources.",
  },
  {
    index: "02",
    icon: Terminal,
    title: "Compute something",
    body: "Python runs in a sandbox and shows the work.",
    prompt: "Model a 30-year mortgage at 6.2% for a $480,000 home. Compare a 15-year term and summarize the trade-off.",
  },
  {
    index: "03",
    icon: FileText,
    title: "Leave with a file",
    body: "Reports, tables, and scripts you can download.",
    prompt: "Create a CSV of the ten largest AI funding rounds of the past year, with company, amount, round, and date.",
  },
];

type EmptyStateProps = {
  onPick: (prompt: string) => void;
};

export function EmptyState({ onPick }: EmptyStateProps) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center px-6 pb-10 pt-16 text-center sm:pt-24">
      <BrandMark size={52} className="shadow-[0_10px_30px_rgba(34,39,43,0.12)]" />
      <p className="eyebrow mt-6">Quiet agent · Phase 1</p>
      <h1 className="mt-3 font-display text-[26px] font-medium tracking-[-0.02em] text-graphite sm:text-[30px]">
        What should we do?
      </h1>
      <p className="mt-3 max-w-md text-[14.5px] leading-relaxed text-muted-foreground">
        Give Avalon a goal. It searches, reads, computes, and returns finished work — with the receipts.
      </p>

      <div className="mt-10 grid w-full gap-2.5 text-left sm:grid-cols-3">
        {SUGGESTIONS.map(suggestion => {
          const Icon = suggestion.icon;
          return (
            <button
              key={suggestion.index}
              type="button"
              onClick={() => onPick(suggestion.prompt)}
              className="group relative flex flex-col rounded-lg border border-line bg-card/80 p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-pine/30 hover:shadow-[0_6px_20px_rgba(34,39,43,0.06)]"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-[9.5px] tracking-[0.18em] text-muted-foreground/70">
                  {suggestion.index}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground/50 transition-colors group-hover:text-pine" strokeWidth={1.6} />
              </div>
              <Icon className="mt-4 h-4 w-4 text-pine" strokeWidth={1.5} />
              <span className="mt-2.5 font-display text-[11.5px] font-medium tracking-wide text-graphite">
                {suggestion.title}
              </span>
              <span className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{suggestion.body}</span>
            </button>
          );
        })}
      </div>

      <p className="mt-8 font-display text-[10px] uppercase tracking-[0.14em] text-muted-foreground/60">
        It asks only when a step is costly or hard to undo.
      </p>
    </div>
  );
}
