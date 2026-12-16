import { useState, type ReactNode } from "react";
import { Menu, Moon, Plus, Sun, X } from "lucide-react";
import { useLocation } from "wouter";
import { useTheme } from "@/contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import { BrandMark } from "./BrandMark";
import { Sidebar } from "./Sidebar";

type AppShellProps = {
  activeId: string | null;
  onNew: () => void;
  children: ReactNode;
};

export function AppShell({ activeId, onNew, children }: AppShellProps) {
  const [, setLocation] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const utils = trpc.useUtils();

  const conversations = trpc.avalon.conversations.list.useQuery(undefined, {
    staleTime: 15_000,
    refetchOnWindowFocus: false,
  });

  const deleteMutation = trpc.avalon.conversations.delete.useMutation({
    onSuccess: (_result, variables) => {
      utils.avalon.conversations.list.invalidate();
      if (variables.id === activeId) setLocation("/");
    },
  });

  const handleNew = () => {
    setMobileOpen(false);
    onNew();
  };

  const handleSelect = (id: string) => {
    setMobileOpen(false);
    setLocation(`/c/${id}`);
  };

  return (
    <div className="dot-grid flex h-dvh w-full overflow-hidden bg-paper">
      <aside className="hidden h-full w-[268px] shrink-0 border-r border-line lg:block">
        <Sidebar
          conversations={conversations.data}
          loading={conversations.isLoading}
          activeId={activeId}
          onNew={handleNew}
          onSelect={handleSelect}
          onDelete={id => deleteMutation.mutate({ id })}
          deletingId={deleteMutation.isPending ? deleteMutation.variables?.id ?? null : null}
        />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-graphite/20 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex h-full w-[300px] max-w-[85vw] flex-col border-r border-line bg-sage shadow-2xl">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 z-10 rounded p-1 text-muted-foreground hover:bg-paper/60"
            >
              <X className="h-4 w-4" strokeWidth={1.6} />
            </button>
            <Sidebar
              conversations={conversations.data}
              loading={conversations.isLoading}
              activeId={activeId}
              onNew={handleNew}
              onSelect={handleSelect}
              onDelete={id => deleteMutation.mutate({ id })}
              deletingId={deleteMutation.isPending ? deleteMutation.variables?.id ?? null : null}
            />
          </div>
        </div>
      ) : null}

      <div className="relative flex min-w-0 flex-1 flex-col">
        <button type="button" onClick={toggleTheme} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} className="absolute right-3 top-3 z-20 rounded-md border border-line bg-card px-2.5 py-1.5 text-xs text-foreground shadow-sm hover:bg-muted">
          {theme === "dark" ? <Sun className="inline h-4 w-4" /> : <Moon className="inline h-4 w-4" />}
          <span className="ml-1.5">{theme === "dark" ? "Light" : "Dark"}</span>
        </button>
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line/70 px-3 lg:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-graphite hover:bg-sage"
            >
              <Menu className="h-4 w-4" strokeWidth={1.8} />
            </button>
            <BrandMark size={22} />
            <span className="font-display text-[12px] tracking-[0.16em] text-graphite">avalon</span>
          </div>
          <button
            type="button"
            aria-label="New conversation"
            onClick={handleNew}
            className="rounded p-1.5 text-graphite hover:bg-sage"
          >
            <Plus className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
