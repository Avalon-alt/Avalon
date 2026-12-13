/** Unique citation numbers that appear in the answer, ascending. */
export function extractCitationNumbers(markdown: string): number[] {
  const found = new Set<number>();
  for (const match of markdown.matchAll(/\[(\d{1,2})\](?!\()/g)) {
    const value = Number(match[1]);
    if (value > 0) found.add(value);
  }
  return [...found].sort((a, b) => a - b);
}

const CODE_SPLIT = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/g;

/**
 * Turn [n] markers outside code into links to the sources panel. Markdown links and code
 * spans/fences are left untouched.
 */
export function linkifyCitations(markdown: string, maxIndex: number): string {
  if (maxIndex <= 0) return markdown;
  return markdown
    .split(CODE_SPLIT)
    .map((part, index) => {
      if (index % 2 === 1) return part;
      return part.replace(/\[(\d{1,2})\](?!\()/g, (match, digits: string) => {
        const value = Number(digits);
        if (value < 1 || value > maxIndex) return match;
        return `[\\[${value}\\]](#source-${value})`;
      });
    })
    .join("");
}
