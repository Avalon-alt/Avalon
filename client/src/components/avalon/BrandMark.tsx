import { cn } from "@/lib/utils";

type BrandMarkProps = {
  size?: number;
  className?: string;
};

/** A quiet terminal glyph: a framed "A" with a single lit status dot. */
export function BrandMark({ size = 28, className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      role="img"
      aria-label="Avalon"
      className={className}
    >
      <rect x="1" y="1" width="26" height="26" rx="7" fill="#22272B" />
      <path d="M7.5 19.5L14 8.5L20.5 19.5" stroke="#E7EDE8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.6 16H17.4" stroke="#7FB59A" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="21" cy="7" r="1.4" fill="#7FB59A" />
    </svg>
  );
}

type WordmarkProps = {
  className?: string;
  caret?: boolean;
  subtitle?: string;
};

export function Wordmark({ className, caret = false, subtitle }: WordmarkProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark size={26} />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-display text-[15px] font-medium tracking-[0.16em] text-graphite",
            caret && "terminal-caret",
          )}
        >
          avalon
        </span>
        {subtitle ? <span className="eyebrow mt-1.5">{subtitle}</span> : null}
      </span>
    </span>
  );
}
