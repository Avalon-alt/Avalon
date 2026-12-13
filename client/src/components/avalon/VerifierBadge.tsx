import { AlertCircle, BadgeCheck, CircleSlash, PencilLine } from "lucide-react";
import type { VerificationStatus } from "@shared/avalon";
import { cn } from "@/lib/utils";

const STATUS = {
  passed: {
    label: "Verified",
    icon: BadgeCheck,
    className: "text-pine",
    lamp: "lamp",
    hint: "An independent verifier pass found no material issues.",
  },
  revised: {
    label: "Revised",
    icon: PencilLine,
    className: "text-amber",
    lamp: "lamp lamp-amber",
    hint: "The verifier corrected part of the answer before delivery.",
  },
  flagged: {
    label: "Flagged",
    icon: AlertCircle,
    className: "text-clay",
    lamp: "lamp lamp-clay",
    hint: "The verifier flagged a claim it could not confirm.",
  },
  skipped: {
    label: "Not verified",
    icon: CircleSlash,
    className: "text-muted-foreground",
    lamp: "lamp bg-muted-foreground/40 shadow-none",
    hint: "The verifier pass was turned off for this run.",
  },
} satisfies Record<VerificationStatus, {
  label: string;
  icon: typeof BadgeCheck;
  className: string;
  lamp: string;
  hint: string;
}>;

type VerifierBadgeProps = {
  status: VerificationStatus | null;
  issues?: string[];
  className?: string;
};

export function VerifierBadge({ status, issues = [], className }: VerifierBadgeProps) {
  if (!status) return null;
  const meta = STATUS[status];
  const Icon = meta.icon;

  return (
    <details className={cn("group relative", className)}>
      <summary
        className={cn(
          "flex list-none items-center gap-1.5 font-display text-[10px] uppercase tracking-[0.12em] [&::-webkit-details-marker]:hidden",
          meta.className,
        )}
        title={meta.hint}
      >
        <span className={meta.lamp} />
        <Icon className="h-3 w-3" strokeWidth={1.8} />
        {meta.label}
      </summary>
      {(issues.length > 0 || status !== "passed") && (
        <div className="absolute bottom-full left-0 z-20 mb-2 w-64 rounded-md border border-line bg-card p-3 text-[11.5px] leading-relaxed text-muted-foreground shadow-lg">
          <p className="mb-1.5 font-display text-[9.5px] uppercase tracking-[0.14em] text-graphite">
            Verifier notes
          </p>
          {issues.length > 0 ? (
            <ul className="list-disc space-y-1 pl-3.5">
              {issues.map((issue, index) => (
                <li key={index}>{issue.replace(/\\([\[\]()])/g, "$1")}</li>
              ))}
            </ul>
          ) : (
            <p>{meta.hint}</p>
          )}
        </div>
      )}
    </details>
  );
}
