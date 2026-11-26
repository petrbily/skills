import { describe, expect, it } from "vitest";

import { activeBlockId, canvasHeight, layoutNotes } from "./note-layout";

describe("layoutNotes", () => {
  it("places notes at their anchors and pushes overlapping ones down", () => {
    expect(
      layoutNotes([
        { id: "c", anchorTop: 200, height: 10 },
        { id: "a", anchorTop: 0, height: 50 },
        { id: "b", anchorTop: 20, height: 30 },
      ]),
    ).toEqual([
      { id: "a", top: 0 },
      { id: "b", top: 58 },
      { id: "c", top: 200 },
    ]);
  });

  it("uses the given gap", () => {
    expect(
      layoutNotes(
        [
          { id: "a", anchorTop: 0, height: 10 },
          { id: "b", anchorTop: 0, height: 10 },
        ],
        2,
      ),
    ).toEqual([
      { id: "a", top: 0 },
      { id: "b", top: 12 },
    ]);
  });
});

describe("activeBlockId", () => {
  const items = [
    { id: "a", anchorTop: 0 },
    { id: "b", anchorTop: 300 },
    { id: "c", anchorTop: 900 },
  ];

  it("picks the last block that starts above a quarter of the viewport", () => {
    expect(activeBlockId(items, 0, 800)).toBe("a");
    expect(activeBlockId(items, 250, 800)).toBe("b");
    expect(activeBlockId(items, 5000, 800)).toBe("c");
  });

  it("falls back to the first block when none has been reached", () => {
    expect(activeBlockId([{ id: "x", anchorTop: 500 }], 0, 800)).toBe("x");
  });

  it("returns null without blocks", () => {
    expect(activeBlockId([], 0, 800)).toBeNull();
  });
});

describe("canvasHeight", () => {
  it("is tall enough for the last card even when the diff is shorter", () => {
    const tops = new Map([
      ["a", 0],
      ["b", 900],
    ]);
    expect(canvasHeight(tops, new Map([["b", 200]]), 500)).toBe(1100);
  });

  it("is at least as tall as the diff content, and assumes 120px for unmeasured cards", () => {
    expect(canvasHeight(new Map([["a", 10]]), new Map(), 2000)).toBe(2000);
    expect(canvasHeight(new Map([["a", 10]]), new Map(), 0)).toBe(130);
  });
});

describe("layoutNotes anchored on the active block", () => {
  it("keeps the active card at its code and stacks the others above and below it", () => {
    const items = ["a", "b", "c", "d"].map((id, i) => ({
      id,
      anchorTop: i * 20,
      height: 100,
    }));
    expect(layoutNotes(items, 8, "c")).toEqual([
      { id: "a", top: -176 },
      { id: "b", top: -68 },
      { id: "c", top: 40 },
      { id: "d", top: 148 },
    ]);
  });

  it("leaves cards above alone when they already fit", () => {
    const items = [
      { id: "a", anchorTop: 0, height: 50 },
      { id: "b", anchorTop: 500, height: 50 },
    ];
    expect(layoutNotes(items, 8, "b")).toEqual([
      { id: "a", top: 0 },
      { id: "b", top: 500 },
    ]);
  });
});
