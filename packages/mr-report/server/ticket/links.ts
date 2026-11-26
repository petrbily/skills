const FIGMA = /https:\/\/(?:www\.)?figma\.com\/(?:design|file|proto|board)\/[^\s)>\]]+/g;

/** Unique Figma design/prototype/board links, in order of appearance. */
export function findFigmaLinks(...texts: string[]): string[] {
  const found = new Set<string>();
  for (const text of texts) for (const match of text.matchAll(FIGMA)) found.add(match[0]);
  return [...found];
}
