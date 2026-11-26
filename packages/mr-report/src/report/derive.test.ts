import { describe, expect, it } from "vitest";

import { fixtureReport } from "../test/fixture";
import {
  acCoverage,
  reportForCommit,
  visibleCommits,
  blocksInFile,
  contentPath,
  orderedBlocks,
  totalUncovered,
} from "./derive";

const file = (path: string) => {
  const found = fixtureReport.files.find((f) => f.path === path);
  if (!found) throw new Error(path);
  return found;
};

describe("orderedBlocks", () => {
  it("orders groups AC → feature → carried → tests → unexplained, blocks in group order", () => {
    expect(orderedBlocks(fixtureReport).map((b) => b.id)).toEqual([
      "b2",
      "b1",
      "b3",
      "b6",
      "b4",
      "b5",
    ]);
  });
});

describe("acCoverage", () => {
  it("counts a block toward an AC through its why or its group", () => {
    expect(acCoverage(fixtureReport).map((c) => [c.ac.id, c.blockIds])).toEqual([
      ["AC1", ["b2"]],
      ["AC2", ["b1", "b4"]],
      ["AC3", []],
    ]);
  });
});

describe("blocksInFile", () => {
  it("returns the blocks touching a file with their earliest range there", () => {
    const inFormat = blocksInFile(fixtureReport, "src/utils/format.ts");
    expect(inFormat.map((x) => x.block.id)).toEqual(["b3"]);
    expect(inFormat[0]?.range).toEqual({
      path: "src/utils/format.ts",
      new: { start: 1, end: 3 },
    });

    const inList = blocksInFile(fixtureReport, "src/expenses/ExpenseList.tsx");
    expect(inList.map((x) => x.block.id)).toEqual(["b2"]);
    expect(inList[0]?.range.new).toEqual({ start: 2, end: 2 });
  });

  it("sorts blocks by where they start", () => {
    expect(
      blocksInFile(fixtureReport, "src/expenses/ExpenseRow.tsx").map((x) => x.block.id),
    ).toEqual(["b3"]);
    expect(blocksInFile(fixtureReport, "nope.ts")).toEqual([]);
  });
});

describe("contentPath", () => {
  it("reads the old side of a renamed file from its old path", () => {
    expect(contentPath(file("src/expenses/renamed file.ts"), "old")).toBe(
      "src/expenses/old name#1.ts",
    );
    expect(contentPath(file("src/expenses/renamed file.ts"), "new")).toBe(
      "src/expenses/renamed file.ts",
    );
    expect(contentPath(file("src/utils/format.ts"), "old")).toBe("src/utils/format.ts");
  });
});

describe("totalUncovered", () => {
  it("counts uncovered spans and files no note mentions", () => {
    expect(totalUncovered(fixtureReport)).toBe(2);
  });
});

describe("commits", () => {
  const C1 = "11a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4";

  it("hides merges that only bring the target branch in, unless asked", () => {
    expect(visibleCommits(fixtureReport, false).map((c) => c.title)).toEqual([
      "Add CSV export of the expense list",
      "Move formatAmount to utils",
    ]);
    expect(visibleCommits(fixtureReport, true)).toHaveLength(3);
  });

  it("renders a commit by substituting its files, groups and blocks", () => {
    const view = reportForCommit(fixtureReport, C1);
    expect(view?.files.map((f) => f.path)).toEqual([
      "src/export/exportCsv.ts",
      "src/expenses/ExpenseList.tsx",
      "src/export/exportCsv.test.ts",
    ]);
    expect(orderedBlocks(view!).map((b) => b.id)).toEqual(["b2", "b1", "b4"]);
    expect(view?.ticket).toBe(fixtureReport.ticket);
    expect(reportForCommit(fixtureReport, "nope")).toBeNull();
  });
});
