import { useEffect, useRef, useState } from "react";
import { ArrowUp, ShieldCheck, Square } from "lucide-react";
import type { DepthPreference } from "@shared/avalon";
import { cn } from "@/lib/utils";
import { DepthControl } from "./DepthControl";

type ComposerProps = {
  onSend: (text: string) => void;
  onStop: () => void;
  isRunning: boolean;
  depth: DepthPreference;
  onDepthChange: (depth: DepthPreference) => void;
  verifier: boolean;
  onVerifierChange: (enabled: boolean) => void;
  failedText?: string | null;
  onFailedTextConsumed?: () => void;
  seedText?: string | null;
  onSeedConsumed?: () => void;
  autoFocus?: boolean;
};

export function Composer({
  onSend,
  onStop,
  isRunning,
  depth,
  onDepthChange,
  verifier,
  onVerifierChange,
  failedText,
  onFailedTextConsumed,
  seedText,
  onSeedConsumed,
  autoFocus = true,
}: ComposerProps) {
  const [draft, setDraft] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const injected = failedText ?? seedText;
    if (!injected) return;
    setDraft(injected);
    if (failedText) onFailedTextConsumed?.();
    else onSeedConsumed?.();
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [failedText, seedText, onFailedTextConsumed, onSeedConsumed]);

  useEffect(() => {
    if (autoFocus) requestAnimationFrame(() => textareaRef.current?.focus());
  }, [autoFocus]);

  const submit = () => {
    const text = draft.trim();
    if (!text || isRunning) return;
    setDraft("");
    onSend(text);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-6 sm:pb-6">
      <div className="rounded-xl border border-line bg-card shadow-[0_2px_16px_rgba(34,39,43,0.05)] transition-colors focus-within:border-pine/30">
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          rows={1}
          maxLength={8000}
          placeholder={isRunning ? "Avalon is working…" : "Ask, build, or investigate. Shift + Enter for a new line."}
          aria-label="Message Avalon"
          className="block max-h-52 w-full resize-none bg-transparent px-4 pb-2 pt-3.5 text-[14.5px] leading-relaxed text-graphite placeholder:text-muted-foreground/60 focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
          <div className="flex items-center gap-2">
            <DepthControl value={depth} onChange={onDepthChange} disabled={isRunning} />
            <button
              type="button"
              aria-pressed={verifier}
              onClick={() => onVerifierChange(!verifier)}
              title={verifier ? "Independent verifier pass is on." : "Verifier pass is off."}
              className={cn(
                "flex items-center gap-1.5 rounded px-2 py-1 font-display text-[9.5px] uppercase tracking-[0.12em] transition-colors",
                verifier ? "text-pine hover:bg-sage/70" : "text-muted-foreground/60 hover:bg-sage/50",
              )}
            >
              <ShieldCheck className="h-3 w-3" strokeWidth={1.8} />
              Verify
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {isRunning ? (
              <button
                type="button"
                onClick={onStop}
                className="flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 font-display text-[9.5px] uppercase tracking-[0.12em] text-graphite transition-colors hover:border-clay/40 hover:text-clay"
              >
                <Square className="h-2.5 w-2.5 fill-current" strokeWidth={0} />
                Stop
              </button>
            ) : null}
            <button
              type="button"
              onClick={submit}
              disabled={!draft.trim() || isRunning}
              aria-label="Send message"
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-md transition-all",
                draft.trim() && !isRunning
                  ? "bg-pine text-paper hover:bg-pine/90"
                  : "bg-sage text-muted-foreground/50",
              )}
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>
      <p className="mt-2 px-1 text-center font-display text-[9px] uppercase tracking-[0.14em] text-muted-foreground/50">
        Avalon may be wrong. Check sources for important decisions.
      </p>
    </div>
  );
}
