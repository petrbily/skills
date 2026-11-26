// @vitest-environment node
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Block, FileEntry } from "../src/report/schema";
import { validateReport } from "../src/report/validate";
import { cloneFixture } from "../src/test/fixture";
import { assembleSnapshot, computeUncovered } from "./assemble";

const file = (
  changes: FileEntry["changes"],
  extra: Partial<FileEntry> = {},
): FileEntry => ({
  path: "src/a.ts",
  status: "modified",
  kind: "text",
  oldLineCount: 50,
  newLineCount: 50,
  changes,
  uncovered: [],
  noNote: false,
  ...extra,
});

const block = (ranges: Block["ranges"]): Block => ({
  id: "x",
  title: "x",
  change: "changed",
  ranges,
  what: "x",
  why: { source: "none", acIds: [], text: "" },
  tests: { status: "none", refs: [] },
  warnings: [],
});

describe("computeUncovered", () => {
  it("splits a change around the part a block covers", () => {
    const f = file([{ new: { start: 10, end: 14 } }]);
    const b = block([{ path: "src/a.ts", new: { start: 11, end: 12 } }]);
    expect(computeUncovered(f, [b])).toEqual([
      { side: "new", start: 10, end: 10 },
      { side: "new", start: 13, end: 14 },
    ]);
  });

  it("treats an old-side deletion covered by a removed block as covered", () => {
    const f = file([{ old: { start: 3, end: 5 } }]);
    const b = block([{ path: "src/a.ts", old: { start: 3, end: 5 } }]);
    expect(computeUncovered(f, [b])).toEqual([]);
  });

  it("lets a whole-file range cover every change", () => {
    const f = file([{ old: { start: 1, end: 2 }, new: { start: 1, end: 9 } }]);
    expect(computeUncovered(f, [block([{ path: "src/a.ts" }])])).toEqual([]);
  });

  it("ignores ranges in other files and lists old spans before new ones", () => {
    const f = file([{ new: { start: 1, end: 1 } }, { old: { start: 7, end: 8 } }]);
    const other = block([{ path: "src/b.ts", new: { start: 1, end: 1 } }]);
    expect(computeUncovered(f, [other])).toEqual([
      { side: "old", start: 7, end: 8 },
      { side: "new", start: 1, end: 1 },
    ]);
  });

  it("has nothing to cover in a binary file", () => {
    expect(computeUncovered(file([], { kind: "binary" }), [])).toEqual([]);
  });
});

describe("assembleSnapshot", () => {
  let dir: string;
  const fixture = cloneFixture();
  const write = (name: string, value: unknown) => {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), JSON.stringify(value, null, 2));
  };
  const C1 = "11a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4";
  /** What collect writes per commit, and what Claude writes for each visible one. */
  const writeCommits = (opts: { analyses?: boolean } = {}) => {
    write(
      "commits.json",
      fixture.commits.map(({ files: _f, groups: _g, blocks: _b, ...info }) => info),
    );
    for (const c of fixture.commits) {
      write(
        `commits/${c.sha}/files.json`,
        c.files.map((f) => ({ ...f, uncovered: [], noNote: false })),
      );
      if (opts.analyses !== false && !c.fromTarget) {
        write(`commits/${c.sha}/analysis.json`, { groups: c.groups, blocks: c.blocks });
      }
    }
  };
  const analysis = () => ({
    figma: fixture.figma,
    groups: structuredClone(fixture.groups),
    blocks: structuredClone(fixture.blocks),
  });

  beforeEach(() => {
    dir = join(
      mkdtempSync(join(tmpdir(), "mr-report-assemble-")),
      "20261111T120000Z-abc1234",
    );
    // mkdtemp gives the parent; the snapshot id is the directory's own name.
    mkdirSync(dir);
    write("mr.json", fixture.mr);
    write(
      "files.json",
      fixture.files.map((f) => ({ ...f, uncovered: [], noNote: false })),
    );
    write("ticket.json", fixture.ticket);
  });

  afterEach(() => {
    rmSync(join(dir, ".."), { recursive: true, force: true });
  });

  it("writes a valid report.json and lists the changes without a note", async () => {
    write("analysis.json", analysis());
    writeCommits();
    const result = await assembleSnapshot(dir, () => new Date("2026-11-11T12:00:00Z"));
    if (!result.ok) throw new Error(JSON.stringify(result.issues));

    expect(result.uncovered).toEqual([
      { path: "src/expenses/ExpenseList.tsx", side: "new", start: 15, end: 15 },
    ]);
    expect(result.filesWithoutNote).toEqual(["docs/screenshot.png"]);
    expect(result.commits).toEqual([
      {
        sha: C1,
        title: "Add CSV export of the expense list",
        uncovered: [
          { path: "src/expenses/ExpenseList.tsx", side: "new", start: 15, end: 15 },
        ],
        filesWithoutNote: [],
      },
      {
        sha: fixture.mr.headSha,
        title: "Move formatAmount to utils",
        uncovered: [],
        filesWithoutNote: ["docs/screenshot.png"],
      },
    ]);
    expect(result.report.snapshotId).toBe("20261111T120000Z-abc1234");
    expect(result.report.generatedAt).toBe("2026-11-11T12:00:00.000Z");
    const onDisk: unknown = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
    const validated = validateReport(onDisk);
    expect(validated.ok && validated.report).toEqual(result.report);
    expect(result.report).toEqual({
      ...fixture,
      generatedAt: "2026-11-11T12:00:00.000Z",
    });
  });

  it("merges blocks written to blocks.*.json files", async () => {
    const a = analysis();
    const b1 = a.blocks.splice(0, 1);
    write("analysis.json", a);
    write("blocks.part-1.json", b1);
    const result = await assembleSnapshot(dir);
    expect(result.ok && result.report.blocks.map((b) => b.id).sort()).toEqual([
      "b1",
      "b2",
      "b3",
      "b4",
      "b5",
      "b6",
    ]);
  });

  it("reports changes that no block covers without failing", async () => {
    const a = analysis();
    a.blocks = a.blocks.filter((b) => b.id !== "b6");
    a.groups = a.groups.map((g) => ({
      ...g,
      blockIds: g.blockIds.filter((id) => id !== "b6"),
    }));
    write("analysis.json", a);
    const result = await assembleSnapshot(dir);
    expect(result.ok && result.uncovered).toEqual([
      { path: "src/expenses/ExpenseList.tsx", side: "new", start: 15, end: 15 },
      { path: "src/expenses/renamed file.ts", side: "old", start: 2, end: 2 },
      { path: "src/expenses/renamed file.ts", side: "new", start: 2, end: 2 },
    ]);
  });

  it("refuses an analysis with a range past the end of a file and writes nothing", async () => {
    const a = analysis();
    a.blocks[0]!.ranges[0]!.new = { start: 1, end: 99 };
    write("analysis.json", a);
    const result = await assembleSnapshot(dir);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.issues.map((i) => i.message)).toContain(
      "ends at line 99 but src/export/exportCsv.ts has 6 lines",
    );
    expect(existsSync(join(dir, "report.json"))).toBe(false);
  });

  it("names analysis.json in schema problems", async () => {
    const a = analysis() as unknown as { blocks: { what: string }[] };
    a.blocks[0]!.what = "";
    write("analysis.json", a);
    const result = await assembleSnapshot(dir);
    expect(!result.ok && result.issues.map((i) => i.path)).toContain(
      "analysis.json:blocks[0].what",
    );
  });

  it("reports a missing analysis.json", async () => {
    const result = await assembleSnapshot(dir);
    expect(!result.ok && result.issues).toEqual([
      { path: "analysis.json", message: "not found" },
    ]);
  });

  it("treats a missing ticket.json as no ticket", async () => {
    rmSync(join(dir, "ticket.json"));
    const a = analysis();
    // Without a ticket there are no ACs to point at.
    for (const b of a.blocks)
      if (b.why.source === "ac") b.why = { source: "none", acIds: [], text: "" };
    a.groups = a.groups.map((g) => ({
      ...g,
      kind: g.kind === "ac" ? "feature" : g.kind,
      acIds: [],
    }));
    write("analysis.json", a);
    const result = await assembleSnapshot(dir);
    expect(result.ok && result.report.ticket).toEqual({
      status: "no-key",
      acSource: "none",
      acs: [],
    });
  });

  it("keeps the user's answer that the MR has no Jira task", async () => {
    write("ticket.json", { status: "none", acSource: "none", acs: [] });
    const a = analysis();
    for (const b of a.blocks)
      if (b.why.source === "ac") b.why = { source: "none", acIds: [], text: "" };
    a.groups = a.groups.map((g) => ({
      ...g,
      kind: g.kind === "ac" ? "feature" : g.kind,
      acIds: [],
    }));
    write("analysis.json", a);
    const result = await assembleSnapshot(dir);
    expect(result.ok ? result.report.ticket.status : result.issues).toBe("none");
  });

  it("requires notes for every commit except merges from the target", async () => {
    write("analysis.json", analysis());
    writeCommits({ analyses: false });
    const result = await assembleSnapshot(dir);
    expect(!result.ok && result.issues.map((i) => i.path).sort()).toEqual([
      `commits/${C1}/analysis.json`,
      `commits/${fixture.mr.headSha}/analysis.json`,
    ]);
  });

  it("reuses the whole-MR notes for an MR with a single commit", async () => {
    write("analysis.json", analysis());
    const only = {
      ...fixture.commits[2]!,
      parents: [fixture.mr.baseSha],
      files: [],
      groups: [],
      blocks: [],
    };
    const { files: _f, groups: _g, blocks: _b, ...info } = only;
    write("commits.json", [info]);
    write(
      `commits/${only.sha}/files.json`,
      fixture.files.map((f) => ({ ...f, uncovered: [], noNote: false })),
    );
    const result = await assembleSnapshot(dir);
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    expect(result.report.commits[0]?.blocks).toEqual(result.report.blocks);
    expect(result.report.commits[0]?.groups).toEqual(result.report.groups);
  });

  it("names the commit in schema problems of its analysis", async () => {
    write("analysis.json", analysis());
    writeCommits();
    const broken = structuredClone(fixture.commits[0]!);
    (broken.blocks[0] as { what: string }).what = "";
    write(`commits/${C1}/analysis.json`, {
      groups: broken.groups,
      blocks: broken.blocks,
    });
    const result = await assembleSnapshot(dir);
    expect(!result.ok && result.issues.map((i) => i.path)).toContain(
      `commits/${C1}/analysis.json:blocks[0].what`,
    );
  });

  it("needs no notes for a commit that changes nothing of its own", async () => {
    write("analysis.json", analysis());
    writeCommits();
    // The merge becomes visible but, compared with the automatic merge, has no changes.
    const commits = JSON.parse(readFileSync(join(dir, "commits.json"), "utf8")) as {
      fromTarget: boolean;
    }[];
    commits[1]!.fromTarget = false;
    write("commits.json", commits);
    const result = await assembleSnapshot(dir);
    expect(result.ok ? [] : result.issues).toEqual([]);
  });
});
