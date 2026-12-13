import { AsyncLocalStorage } from "node:async_hooks";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL ?? "";
const key = process.env.SUPABASE_ANON_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY ?? "";
const requestStore = new AsyncLocalStorage<{ client: SupabaseClient; user: User }>();

export function createAnonClient(token?: string): SupabaseClient {
  if (!url || !key) throw new Error("Supabase URL and publishable/anon key must be configured.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  });
}

export async function authenticateSupabaseToken(token: string): Promise<{ client: SupabaseClient; user: User } | null> {
  if (!token) return null;
  try {
    const client = createAnonClient(token);
    const { data, error } = await client.auth.getUser(token);
    return error || !data.user ? null : { client, user: data.user };
  } catch {
    return null;
  }
}

export function withSupabaseRequest<T>(ctx: { client: SupabaseClient; user: User }, fn: () => T): T {
  return requestStore.run(ctx, fn);
}
export function currentSupabase(): { client: SupabaseClient; user: User } {
  const ctx = requestStore.getStore();
  if (!ctx) throw new Error("An authenticated Supabase request is required.");
  return ctx;
}
