import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { blocksInFile } from "../report/derive";
import { fixtureReport } from "../test/fixture";
import { NotesColumn } from "./notes-column";

describe("NotesColumn", () => {
  it("lays cards out on a scrollable canvas that follows the diff's scroll", () => {
    const items = blocksInFile(fixtureReport, "src/expenses/ExpenseList.tsx");
    const { container } = render(
      <NotesColumn
        items={items}
        positions={new Map([["b2", 900]])}
        canvasHeight={1100}
        scrollTop={300}
        activeBlockId={null}
        onSelect={vi.fn()}
        onOpenRef={vi.fn()}
        onHeights={vi.fn()}
      />,
    );
    const scroller = container.querySelector<HTMLElement>("[data-notes-scroller]");
    const canvas = container.querySelector<HTMLElement>("[data-notes-canvas]");
    expect(scroller?.className).toContain("overflow-y-auto");
    expect(scroller?.scrollTop).toBe(300);
    expect(canvas?.style.height).toBe("1100px");
    expect(container.querySelector<HTMLElement>('[data-note-id="b2"]')?.style.top).toBe(
      "900px",
    );
  });
});
