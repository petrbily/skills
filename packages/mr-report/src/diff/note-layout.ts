/**
 * Places note cards next to the blocks they describe. Without an anchor, each
 * card sits at its block's top unless the card above would overlap it, in
 * which case it is pushed down. With `anchorId` (the active block), that card
 * sits exactly at its block; cards before it are stacked upward from it and
 * cards after it downward, so dense blocks never drag the active note away
 * from its code.
 */
export function layoutNotes(
  items: { id: string; anchorTop: number; height: number }[],
  gap = 8,
  anchorId: string | null = null,
): { id: string; top: number }[] {
  const sorted = [...items].sort((a, b) => a.anchorTop - b.anchorTop);
  const pivot = anchorId === null ? -1 : sorted.findIndex((i) => i.id === anchorId);
  const tops = new Array<number>(sorted.length);

  let nextFree = Number.NEGATIVE_INFINITY;
  for (let i = Math.max(pivot, 0); i < sorted.length; i++) {
    const item = sorted[i]!;
    tops[i] = i === pivot ? item.anchorTop : Math.max(item.anchorTop, nextFree);
    nextFree = tops[i]! + item.height + gap;
  }
  for (let i = pivot - 1; i >= 0; i--) {
    const item = sorted[i]!;
    tops[i] = Math.min(item.anchorTop, tops[i + 1]! - item.height - gap);
  }
  return sorted.map((item, i) => ({ id: item.id, top: tops[i]! }));
}

/**
 * The block being read: the last one that starts above the first quarter of the
 * viewport, or the first block when none has been reached yet.
 */
export function activeBlockId(
  items: { id: string; anchorTop: number }[],
  scrollTop: number,
  viewportHeight: number,
): string | null {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => a.anchorTop - b.anchorTop);
  const line = scrollTop + viewportHeight * 0.25;
  let active = sorted[0]?.id ?? null;
  for (const item of sorted) if (item.anchorTop <= line) active = item.id;
  return active;
}

/** Assumed height of a card that has not been measured yet. */
export const DEFAULT_NOTE_HEIGHT = 120;

/**
 * Height of the notes canvas: the diff's content height, or more when stacked
 * cards run past it, so every card stays reachable by scrolling the notes.
 */
export function canvasHeight(
  tops: Map<string, number>,
  heights: Map<string, number>,
  contentHeight: number,
): number {
  let bottom = contentHeight;
  for (const [id, top] of tops) {
    bottom = Math.max(bottom, top + (heights.get(id) ?? DEFAULT_NOTE_HEIGHT));
  }
  return bottom;
}
