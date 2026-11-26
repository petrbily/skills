// @vitest-environment node
import { describe, expect, it } from "vitest";

import { countLines, parseHunks, parseNameStatusZ, parseNumstatBinaryZ } from "./diff";
import { classifyFile } from "./classify";

describe("parseHunks", () => {
  it("reads both sides and treats a zero count as an absent side", () => {
    expect(parseHunks("@@ -3,2 +3,0 @@\n@@ -10 +9,4 @@ context")).toEqual([
      { old: { start: 3, end: 4 } },
      { old: { start: 10, end: 10 }, new: { start: 9, end: 12 } },
    ]);
  });

  it("ignores everything that is not a hunk header", () => {
    const patch = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -0,0 +1,2 @@\n+a\n+b\n";
    expect(parseHunks(patch)).toEqual([{ new: { start: 1, end: 2 } }]);
  });
});

describe("parseNameStatusZ", () => {
  it("parses renames, copies, type changes and plain statuses", () => {
    expect(
      parseNameStatusZ("R087\0a.ts\0b.ts\0M\0c.ts\0C100\0d.ts\0e.ts\0T\0f\0D\0g\0A\0h\0"),
    ).toEqual([
      { status: "renamed", oldPath: "a.ts", path: "b.ts" },
      { status: "modified", path: "c.ts" },
      { status: "added", path: "e.ts" },
      { status: "modified", path: "f" },
      { status: "deleted", path: "g" },
      { status: "added", path: "h" },
    ]);
  });
});

describe("parseNumstatBinaryZ", () => {
  it("returns the paths whose counts are both '-', using the new path for renames", () => {
    const out = "1\t2\ta.ts\0-\t-\timg.png\0-\t-\t\0old.bin\0new.bin\0";
    expect([...parseNumstatBinaryZ(out)].sort()).toEqual(["img.png", "new.bin"]);
  });
});

describe("countLines", () => {
  it.each([
    ["", 0],
    ["a", 1],
    ["a\n", 1],
    ["a\nb", 2],
  ])("%j has %i lines", (text, expected) => {
    expect(countLines(Buffer.from(text))).toBe(expected);
  });
});

describe("classifyFile", () => {
  it.each([
    ["src/a.ts", false, false, "text"],
    ["img.png", true, false, "binary"],
    ["pnpm-lock.yaml", false, false, "generated"],
    ["sub/package-lock.json", false, false, "generated"],
    ["go.sum", false, false, "generated"],
    ["vendor/lib.min.js", false, false, "generated"],
    ["src/__snapshots__/a.test.ts.snap", false, false, "generated"],
    ["src/api/generated/client.ts", false, false, "generated"],
    ["src/__generated__/types.ts", false, false, "generated"],
    ["src/schema.ts", false, true, "generated"],
  ] as const)("%s → %s", (path, binary, attr, expected) => {
    expect(classifyFile(path, binary, attr)).toBe(expected);
  });
});
