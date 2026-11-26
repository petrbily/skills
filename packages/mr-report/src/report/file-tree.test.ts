import { describe, expect, it } from "vitest";

import { fixtureReport } from "../test/fixture";
import type { FileEntry } from "./schema";
import { type TreeNode, buildFileTree, lineCounts } from "./file-tree";

const file = (path: string, changes: FileEntry["changes"] = []): FileEntry => ({
  path,
  status: "modified",
  kind: "text",
  oldLineCount: 10,
  newLineCount: 10,
  changes,
  uncovered: [],
  noNote: false,
});

/** A compact picture of the tree: "dir/" for folders, names for files. */
function shape(nodes: TreeNode[]): unknown[] {
  return nodes.map((n) =>
    n.type === "dir" ? { [`${n.name}/`]: shape(n.children) } : n.name,
  );
}

describe("lineCounts", () => {
  it("counts added and removed lines from the hunks", () => {
    const list = fixtureReport.files.find(
      (f) => f.path === "src/expenses/ExpenseList.tsx",
    )!;
    expect(lineCounts(list)).toEqual({ added: 6, removed: 1 });
    expect(lineCounts(file("x", []))).toEqual({ added: 0, removed: 0 });
  });
});

describe("buildFileTree", () => {
  it("puts folders first, then files, alphabetically", () => {
    expect(shape(buildFileTree(fixtureReport.files))).toEqual([
      { "docs/": ["screenshot.png"] },
      {
        "src/": [
          { "expenses/": ["ExpenseList.tsx", "ExpenseRow.tsx", "renamed file.ts"] },
          { "export/": ["exportCsv.test.ts", "exportCsv.ts"] },
          { "utils/": ["format.ts"] },
        ],
      },
      "package-lock.json",
    ]);
  });

  it("collapses chains of single folders into one row", () => {
    const tree = buildFileTree([file("a/b/c/x.ts"), file("a/b/c/y.ts")]);
    expect(shape(tree)).toEqual([{ "a/b/c/": ["x.ts", "y.ts"] }]);
    expect(tree[0]).toMatchObject({ type: "dir", path: "a/b/c" });
  });

  it("does not collapse a folder that also holds files", () => {
    expect(shape(buildFileTree([file("a/top.ts"), file("a/b/x.ts")]))).toEqual([
      { "a/": [{ "b/": ["x.ts"] }, "top.ts"] },
    ]);
  });

  it("sums line counts and changed files up the folders", () => {
    const tree = buildFileTree([
      file("src/a.ts", [{ new: { start: 1, end: 3 } }]),
      file("src/b.ts", [{ old: { start: 1, end: 2 }, new: { start: 1, end: 1 } }]),
    ]);
    expect(tree[0]).toMatchObject({ type: "dir", added: 4, removed: 2, fileCount: 2 });
  });
});
