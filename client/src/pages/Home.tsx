import { useState } from "react";
import { useLocation } from "wouter";
import { AppShell } from "@/components/avalon/AppShell";
import { ChatShell } from "@/components/avalon/ChatShell";

export default function Home() {
  const [, setLocation] = useLocation();
  const [resetKey, setResetKey] = useState(0);

  const handleNew = () => {
    setResetKey(key => key + 1);
    if (window.location.pathname !== "/") setLocation("/");
  };

  return (
    <AppShell activeId={null} onNew={handleNew}>
      <ChatShell
        key={resetKey}
        conversationId={null}
        initialMessages={[]}
        onFinished={conversationId => {
          if (conversationId) setLocation(`/c/${conversationId}`);
        }}
      />
    </AppShell>
  );
}
