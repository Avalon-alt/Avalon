import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import { startLogin } from "./const";
import "./index.css";

const queryClient = new QueryClient();

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  startLogin();
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Mutation Error]", error);
  }
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      async headers() {
        const { getAccessToken } = await import("./lib/supabase");
        return { Authorization: `Bearer ${await getAccessToken()}` };
      },
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

const root = createRoot(document.getElementById("root")!);
const render = (node: React.ReactNode) => root.render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
  </trpc.Provider>
);
void import("./lib/supabase").then(async ({ initializeAnonymousAuth }) => {
  await initializeAnonymousAuth();
  if (window.location.pathname === "/ava-0.05-lab") {
    const { default: Ava05Lab } = await import("./pages/Ava05Lab");
    render(<Ava05Lab />);
  } else {
    const { default: App } = await import("./App");
    render(<App />);
  }
}).catch(error => {
  console.error("Anonymous authentication failed", error);
  document.getElementById("root")!.textContent = "Could not initialize a secure browser session. Please reload.";
});
