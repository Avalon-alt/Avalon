import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
export const supabase = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
let ready: Promise<void> | null = null;
export function initializeAnonymousAuth(): Promise<void> {
  if (!ready) ready = (async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
    }
  })();
  return ready;
}
export async function getAccessToken(): Promise<string> {
  await initializeAnonymousAuth();
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error("Anonymous session unavailable. Reload and try again.");
  return data.session.access_token;
}
