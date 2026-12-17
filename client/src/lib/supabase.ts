import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

function makeClient(): SupabaseClient | null {
  if (!url || !key) return null;
  try {
    return createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  } catch {
    // Keep the client renderable and show a configuration message instead of a blank page.
    return null;
  }
}

export const supabase = makeClient();
export const isSupabaseConfigured = supabase !== null;
let ready: Promise<void> | null = null;

function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error("Avalon chat is not configured in this environment. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then reload.");
  }
  return supabase;
}

export function initializeAnonymousAuth(): Promise<void> {
  if (!ready) ready = (async () => {
    const client = requireSupabase();
    const { data } = await client.auth.getSession();
    if (!data.session) {
      const { error } = await client.auth.signInAnonymously();
      if (error) throw error;
    }
  })().catch(error => {
    ready = null;
    throw error;
  });
  return ready;
}

export async function getAccessToken(): Promise<string> {
  await initializeAnonymousAuth();
  const { data, error } = await requireSupabase().auth.getSession();
  if (error || !data.session) throw new Error("Anonymous session unavailable. Reload and try again.");
  return data.session.access_token;
}
