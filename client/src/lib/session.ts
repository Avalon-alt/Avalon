const SESSION_STORAGE_KEY = "avalon.session.v1";

function createKey(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid.replace(/-/g, "");
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

let cached: string | null = null;

/** Anonymous, browser-local identity. Conversations belong to this key only. */
export function getSessionKey(): string {
  if (cached) return cached;
  try {
    const stored = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (stored && /^[A-Za-z0-9_-]{8,64}$/.test(stored)) {
      cached = stored;
      return stored;
    }
    const key = createKey();
    window.localStorage.setItem(SESSION_STORAGE_KEY, key);
    cached = key;
    return key;
  } catch {
    // Private mode or storage disabled: keep the key for this page only.
    cached = cached ?? createKey();
    return cached;
  }
}
