import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import ConversationPage from "./pages/ConversationPage";
import Home from "./pages/Home";
import Ava05Lab from "./pages/Ava05Lab";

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
