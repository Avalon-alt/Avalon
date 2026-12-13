import { useEffect, useRef } from "react";
import type { MessageView } from "@shared/avalon";
import type { LiveAssistant } from "@/hooks/useChat";
import { AssistantMessage } from "./AssistantMessage";
import { UserMessage } from "./UserMessage";

type MessageListProps = {
  messages: MessageView[];
  pendingUser: MessageView | null;
  live: LiveAssistant | null;
};

export function MessageList({ messages, pendingUser, live }: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  const lastLiveContent = live?.content.length ?? 0;
  const lastLiveStatus = live?.statusLabel ?? "";

  useEffect(() => {
    const container = scrollRef.current;
    if (!container || !stickRef.current) return;
    container.scrollTop = container.scrollHeight;
  }, [messages.length, pendingUser, lastLiveContent, lastLiveStatus]);

  return (
    <div
      ref={scrollRef}
      onScroll={event => {
        const container = event.currentTarget;
        const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
        stickRef.current = distance < 120;
      }}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
        {messages.map(message =>
          message.role === "user" ? (
            <UserMessage key={message.id} content={message.content} />
          ) : (
            <AssistantMessage key={message.id} message={message} />
          ),
        )}
        {pendingUser ? <UserMessage content={pendingUser.content} /> : null}
        {live ? <AssistantMessage message={live} live /> : null}
        <div className="h-2" />
      </div>
    </div>
  );
}
