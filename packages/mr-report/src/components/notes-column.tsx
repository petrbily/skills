import { useEffect, useRef } from "react";

import type { Block, BlockRange, CodeRef } from "../report/schema";
import { NoteCard } from "./note-card";

/**
 * The notes for the file in view. With `positions` (from the diff's scroll
 * state) each card sits next to its block; without them, cards are stacked.
 * Card heights are reported back so overlapping cards can be pushed apart.
 */
export function NotesColumn(props: {
  items: { block: Block; range: BlockRange }[];
  positions: Map<string, number> | null;
  /** Height of the positioned canvas (see canvasHeight). */
  canvasHeight: number;
  scrollTop: number;
  activeBlockId: string | null;
  onSelect: (id: string) => void;
  onOpenRef: (ref: CodeRef) => void;
  onHeights: (heights: Map<string, number>) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const { onHeights, scrollTop } = props;
  const positioned = props.positions !== null;

  // Follow the diff. The column can still be scrolled on its own when cards
  // run past the end of the code.
  useEffect(() => {
    if (positioned && scroller.current) scroller.current.scrollTop = scrollTop;
  }, [positioned, scrollTop]);

  useEffect(() => {
    const root = container.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const heights = new Map<string, number>();
      root.querySelectorAll<HTMLElement>("[data-note-id]").forEach((el) => {
        heights.set(el.dataset.noteId ?? "", el.offsetHeight);
      });
      onHeights(heights);
    };
    const observer = new ResizeObserver(measure);
    root.querySelectorAll("[data-note-id]").forEach((el) => observer.observe(el));
    measure();
    return () => observer.disconnect();
  }, [props.items, onHeights]);

  if (props.items.length === 0) {
    return <p className="text-content-muted p-4 text-sm">No notes for this file.</p>;
  }

  const cards = props.items.map(({ block }) => {
    const top = props.positions?.get(block.id);
    return (
      <div
        key={block.id}
        data-note-id={block.id}
        className={positioned ? "absolute right-3 left-3" : undefined}
        style={positioned && top !== undefined ? { top } : undefined}
      >
        <NoteCard
          block={block}
          active={props.activeBlockId === block.id}
          onSelect={() => props.onSelect(block.id)}
          onOpenRef={props.onOpenRef}
        />
      </div>
    );
  });

  if (!positioned) {
    return (
      <div ref={container} className="h-full space-y-3 overflow-y-auto p-3">
        {cards}
      </div>
    );
  }
  return (
    <div ref={scroller} data-notes-scroller className="h-full overflow-y-auto">
      <div
        ref={container}
        data-notes-canvas
        className="relative"
        style={{ height: props.canvasHeight }}
      >
        {cards}
      </div>
    </div>
  );
}
