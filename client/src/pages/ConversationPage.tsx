import { useLocation, useParams } from "wouter";
import { AppShell } from "@/components/avalon/AppShell";
import { ChatShell } from "@/components/avalon/ChatShell";
import NotFound from "@/pages/NotFound";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

export default function ConversationPage() {
  const params = useParams<{ id: string }>();
  const conversationId = params.id ?? "";
  const [, setLocation] = useLocation();
  const utils = trpc.useUtils();

  const conversation = trpc.avalon.conversations.get.useQuery(
    { id: conversationId },
    { enabled: conversationId.length > 0, retry: false },
  );

  const handleNew = () => setLocation("/");

  if (conversation.error?.data?.code === "NOT_FOUND") {
    return <NotFound />;
  }

  return (
    <AppShell activeId={conversationId} onNew={handleNew}>
      {conversation.isLoading ? (
        <ChatShell
          conversationId={conversationId}
          initialMessages={[]}
          loading
          onFinished={() => undefined}
        />
      ) : conversation.error ? (
        <div className="flex min-h-0 flex-1 items-center justify-center px-6">
          <div className="max-w-sm text-center">
            <p className="eyebrow">Connection</p>
            <h1 className="mt-2 font-display text-lg text-graphite">Couldn't load this conversation.</h1>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              {conversation.error.message || "The database did not answer."}
            </p>
            <Button
              variant="outline"
              className="mt-5 border-line bg-card font-display text-[11px] uppercase tracking-wider"
              onClick={() => void conversation.refetch()}
            >
              Try again
            </Button>
          </div>
        </div>
      ) : conversation.data ? (
        <ChatShell
          key={conversation.data.id}
          conversationId={conversation.data.id}
          title={conversation.data.title}
          initialMessages={conversation.data.messages}
          onFinished={() => {
            void utils.avalon.conversations.get.invalidate({ id: conversationId });
            void utils.avalon.conversations.list.invalidate();
          }}
        />
      ) : null}
    </AppShell>
  );
}
