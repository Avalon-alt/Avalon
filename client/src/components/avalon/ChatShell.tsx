import { useState } from "react";
import { X } from "lucide-react";
import type { MessageView } from "@shared/avalon";
import { useChat } from "@/hooks/useChat";
import { trpc } from "@/lib/trpc";
import { Composer } from "./Composer";
import { EmptyState } from "./EmptyState";
import { MessageList } from "./MessageList";

type ChatShellProps = {
  conversationId: string | null;
  title?: string;
  initialMessages: MessageView[];
  loading?: boolean;
  onFinished: (conversationId: string | null) => void;
};

export function ChatShell({
  conversationId,
  title,
  initialMessages,
  loading = false,
  onFinished,
}: ChatShellProps) {
  const utils = trpc.useUtils();
  const [seedText, setSeedText] = useState<string | null>(null);

  const chat = useChat({
    conversationId,
    initialMessages,
    onConversationStarted: () => {
      utils.avalon.conversations.list.invalidate();
    },
    onRunFinished: finishedId => {
      utils.avalon.conversations.list.invalidate();
      onFinished(finishedId);
    },
    onTitle: () => {
      utils.avalon.conversations.list.invalidate();
    },
  });

  const isEmpty = chat.messages.length === 0 && !chat.pendingUser && !chat.live;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {title ? (
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line/60 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="eyebrow hidden sm:inline">Conversation</span>
            <span className="truncate font-display text-[12px] tracking-wide text-graphite">
              {title}
            </span>
          </div>
          {chat.isRunning ? (
            <span className="flex shrink-0 items-center gap-1.5 font-display text-[9.5px] uppercase tracking-[0.12em] text-amber">
              <span className="lamp lamp-amber lamp-live" />
              Working
            </span>
          ) : null}
        </header>
      ) : null}

      {loading ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl animate-pulse space-y-8 px-4 py-8 sm:px-6">
            <div className="ml-auto h-10 w-2/3 rounded-2xl bg-sage/80" />
            <div className="space-y-3">
              <div className="h-3 w-24 rounded bg-sage" />
              <div className="h-3 w-full rounded bg-sage/80" />
              <div className="h-3 w-5/6 rounded bg-sage/70" />
              <div className="h-3 w-2/3 rounded bg-sage/60" />
            </div>
          </div>
        </div>
      ) : isEmpty ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <EmptyState onPick={prompt => setSeedText(prompt)} />
        </div>
      ) : (
        <MessageList messages={chat.messages} pendingUser={chat.pendingUser} live={chat.live} />
      )}

      {chat.error ? (
        <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
          <div className="mb-2 flex items-start justify-between gap-3 rounded-md border border-clay/25 bg-clay/[0.06] px-3 py-2">
            <p className="text-[12.5px] leading-relaxed text-clay">{chat.error}</p>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={chat.clearError}
              className="mt-0.5 shrink-0 rounded p-0.5 text-clay/70 hover:bg-clay/10"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </div>
        </div>
      ) : null}

      <Composer
        onSend={text => {
          void chat.send(text);
        }}
        onStop={chat.stop}
        isRunning={chat.isRunning}
        depth={chat.depthPreference}
        onDepthChange={chat.setDepthPreference}
        verifier={chat.verifier}
        onVerifierChange={chat.setVerifier}
        failedText={chat.failedText}
        onFailedTextConsumed={chat.consumeFailedText}
        seedText={seedText}
        onSeedConsumed={() => setSeedText(null)}
      />
    </div>
  );
}
