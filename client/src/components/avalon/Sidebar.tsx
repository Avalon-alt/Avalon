import { useMemo, useState } from "react";
import { MessageSquare, Plus, Trash2 } from "lucide-react";
import type { ConversationSummary } from "@shared/avalon";
import { dayBucket, formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Wordmark } from "./BrandMark";

type SidebarProps = {
  conversations: ConversationSummary[] | undefined;
  loading: boolean;
  activeId: string | null;
  onNew: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  deletingId: string | null;
  className?: string;
};

const BUCKET_ORDER: Array<ReturnType<typeof dayBucket>> = [
  "Today",
  "Yesterday",
  "Previous 7 days",
  "Older",
];

export function Sidebar({
  conversations,
  loading,
  activeId,
  onNew,
  onSelect,
  onDelete,
  deletingId,
  className,
}: SidebarProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, ConversationSummary[]>();
    for (const conversation of conversations ?? []) {
      const bucket = dayBucket(conversation.updatedAt);
      const list = map.get(bucket) ?? [];
      list.push(conversation);
      map.set(bucket, list);
    }
    return BUCKET_ORDER.filter(bucket => (map.get(bucket)?.length ?? 0) > 0).map(bucket => ({
      bucket,
      items: map.get(bucket) ?? [],
    }));
  }, [conversations]);

  return (
    <div className={cn("flex h-full flex-col bg-sage/70", className)}>
      <div className="flex items-center justify-between px-4 pb-5 pt-5">
        <Wordmark subtitle="quiet agent" />
      </div>

      <div className="px-3">
        <button
          type="button"
          onClick={onNew}
          className="group flex w-full items-center justify-between rounded-md border border-line bg-paper/70 px-3 py-2.5 text-left transition-colors hover:border-pine/30 hover:bg-paper"
        >
          <span className="flex items-center gap-2 font-display text-[12px] tracking-wide text-graphite">
            <Plus className="h-3.5 w-3.5 text-pine" strokeWidth={1.8} />
            New conversation
          </span>
          <span className="font-display text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
            ⌘K
          </span>
        </button>
      </div>

      <div className="mt-5 flex-1 overflow-y-auto px-3 pb-4">
        {loading && !conversations ? (
          <div className="space-y-2 px-1 pt-2">
            {[0, 1, 2].map(index => (
              <div key={index} className="h-9 animate-pulse rounded-md bg-sage-deep/60" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <p className="px-2 pt-3 text-[12.5px] leading-relaxed text-muted-foreground">
            No conversations yet. Start with a question or a task.
          </p>
        ) : (
          groups.map(group => (
            <section key={group.bucket} className="mb-4">
              <h2 className="eyebrow px-2 pb-1.5">{group.bucket}</h2>
              <ul className="space-y-0.5">
                {group.items.map(conversation => {
                  const active = conversation.id === activeId;
                  const confirming = confirmingId === conversation.id;
                  return (
                    <li key={conversation.id}>
                      <div
                        className={cn(
                          "group relative flex items-center rounded-md transition-colors",
                          active ? "bg-paper shadow-[0_1px_0_rgba(34,39,43,0.04)]" : "hover:bg-paper/60",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmingId(null);
                            onSelect(conversation.id);
                          }}
                          className="flex min-w-0 flex-1 items-start gap-2 px-2 py-2 text-left"
                        >
                          <MessageSquare
                            className={cn(
                              "mt-0.5 h-3 w-3 shrink-0",
                              active ? "text-pine" : "text-muted-foreground/70",
                            )}
                            strokeWidth={1.6}
                          />
                          <span className="min-w-0">
                            <span
                              className={cn(
                                "block truncate text-[12.5px] leading-snug",
                                active ? "text-graphite" : "text-graphite/80",
                              )}
                            >
                              {conversation.title}
                            </span>
                            <span className="mt-0.5 block font-display text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/70">
                              {formatClock(conversation.updatedAt)}
                            </span>
                          </span>
                        </button>
                        {confirming ? (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmingId(null);
                              onDelete(conversation.id);
                            }}
                            className="mr-1.5 shrink-0 rounded px-1.5 py-1 font-display text-[9.5px] uppercase tracking-wider text-clay hover:bg-clay/10"
                          >
                            Delete?
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Delete ${conversation.title}`}
                            onClick={() => setConfirmingId(conversation.id)}
                            disabled={deletingId === conversation.id}
                            className="mr-1.5 shrink-0 rounded p-1 text-muted-foreground/50 opacity-0 transition-opacity hover:bg-clay/10 hover:text-clay focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-30"
                          >
                            <Trash2 className="h-3 w-3" strokeWidth={1.6} />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="border-t border-line/80 px-4 py-4">
        <div className="flex items-center gap-2">
          <span className="lamp" />
          <span className="font-display text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            Local session
          </span>
        </div>
        <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground/80">
          Conversations stay tied to this browser. No account needed.
        </p>
      </div>
    </div>
  );
}
