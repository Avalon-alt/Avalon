import type { DepthPreference } from "@shared/avalon";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ value: DepthPreference; label: string; hint: string }> = [
  { value: "auto", label: "Auto", hint: "Avalon chooses instant or extended based on the task." },
  { value: "instant", label: "Instant", hint: "Direct answer, light tool use, fast return." },
  { value: "extended", label: "Extended", hint: "Research, code, and files; more steps before the answer." },
];

type DepthControlProps = {
  value: DepthPreference;
  onChange: (value: DepthPreference) => void;
  disabled?: boolean;
};

export function DepthControl({ value, onChange, disabled }: DepthControlProps) {
  return (
    <div
      className="flex items-center gap-0.5 rounded-md border border-line/80 bg-paper/60 p-0.5"
      role="radiogroup"
      aria-label="Thinking depth"
    >
      {OPTIONS.map(option => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.hint}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded px-2 py-1 font-display text-[9.5px] uppercase tracking-[0.12em] transition-colors disabled:opacity-50",
              active
                ? "bg-pine text-paper shadow-sm"
                : "text-muted-foreground hover:bg-sage/70 hover:text-graphite",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
