/** Tiny, explicitly curated offline geography facts for supported questions. */
export function solveGeography(text: string): string | null {
  const normalized = text.toLowerCase().replace(/[?!.,]/g, " ").replace(/\s+/g, " ").trim();
  const asksFranceContinent =
    /\bcontinent\b.*\bfrance\b/.test(normalized) ||
    /\bcontent\s+(?:of|for)\s+france\b/.test(normalized) ||
    /\bfrance\b.*\bcontinent\b/.test(normalized);

  if (!asksFranceContinent) return null;
  return "If you mean the continent: mainland France is in Europe. France also has overseas regions and territories outside Europe.";
}
