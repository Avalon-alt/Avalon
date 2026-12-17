import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import ConversationPage from "./pages/ConversationPage";
import Home from "@/pages/Home";
import Ava05Lab from "@/pages/Ava05Lab";
import { isSupabaseConfigured } from "@/lib/supabase";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/ava-0.05-lab" component={Ava05Lab} />
      <Route path="/c/:id" component={ConversationPage} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  if (!isSupabaseConfigured) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
        <section className="w-full max-w-xl space-y-4 rounded-xl border border-line bg-card p-8 shadow-sm">
          <p className="eyebrow">Ava 0.05 beta · setup required</p>
          <h1 className="font-display text-2xl">Avalon is ready; chat auth is not configured here.</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            This Preview needs the public Supabase project URL and anonymous key to create a browser session.
            Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> for this environment,
            then reload. No AI inference provider is involved.
          </p>
        </section>
      </main>
    );
  }

  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark" switchable>
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
