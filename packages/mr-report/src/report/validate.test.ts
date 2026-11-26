import { describe, expect, it } from "vitest";

import { cloneFixture, fixtureReport } from "../test/fixture";
import { type ValidationIssue, validateReport } from "./validate";

function issuesOf(input: unknown): ValidationIssue[] {
  const result = validateReport(input);
  if (result.ok) throw new Error("expected the report to be rejected");
  return result.issues;
}

function block(report: ReturnType<typeof cloneFixture>, id: string) {
  const found = report.blocks.find((b) => b.id === id);
  if (!found) throw new Error(`fixture has no block ${id}`);
  return found;
}

describe("validateReport", () => {
  it("accepts the fixture report", () => {
    const result = validateReport(fixtureReport);
    expect(result.ok ? [] : result.issues).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("rejects duplicate block ids", () => {
    const report = cloneFixture();
    block(report, "b2").id = "b1";
    const issues = issuesOf(report);
    expect(
      issues.some((i) => i.path === "blocks[1].id" && i.message.includes("duplicate")),
    ).toBe(true);
  });

  it("rejects a block that is in no group", () => {
    const report = cloneFixture();
    report.groups = report.groups.filter((g) => g.id !== "g-unexplained");
    const issues = issuesOf(report);
    expect(issues.some((i) => i.message.includes("b5"))).toBe(true);
  });

  it("rejects a block in two groups", () => {
    const report = cloneFixture();
    report.groups[0]!.blockIds.push("b1");
    const issues = issuesOf(report);
    expect(issues.some((i) => i.message.includes("b1"))).toBe(true);
  });

  it("rejects a group pointing at a missing block", () => {
    const report = cloneFixture();
    report.groups[0]!.blockIds.push("b99");
    const issues = issuesOf(report);
    expect(
      issues.some((i) => i.path === "groups[0].blockIds[1]" && i.message.includes("b99")),
    ).toBe(true);
  });

  it("rejects a new-side range past the end of the file", () => {
    const report = cloneFixture();
    block(report, "b1").ranges[0]!.new = { start: 1, end: 99 };
    const issues = issuesOf(report);
    expect(issues.map((i) => i.message)).toContain(
      "ends at line 99 but src/export/exportCsv.ts has 6 lines",
    );
  });

  it("rejects an old-side range on an added file", () => {
    const report = cloneFixture();
    block(report, "b1").ranges[0]!.old = { start: 1, end: 1 };
    const issues = issuesOf(report);
    expect(issues.some((i) => i.path === "blocks[0].ranges[0].old")).toBe(true);
  });

  it("rejects a new-side range on a deleted file", () => {
    const report = cloneFixture();
    report.files.push({
      path: "src/gone.ts",
      status: "deleted",
      kind: "text",
      oldLineCount: 4,
      newLineCount: 0,
      changes: [{ old: { start: 1, end: 4 } }],
      uncovered: [],
      noNote: false,
    });
    block(report, "b6").ranges.push({ path: "src/gone.ts", new: { start: 1, end: 1 } });
    const issues = issuesOf(report);
    expect(issues.some((i) => i.path === "blocks[5].ranges[1].new")).toBe(true);
  });

  it("rejects a line range on a binary file", () => {
    const report = cloneFixture();
    block(report, "b6").ranges.push({
      path: "docs/screenshot.png",
      new: { start: 1, end: 1 },
    });
    const issues = issuesOf(report);
    expect(issues.some((i) => i.message.includes("binary"))).toBe(true);
  });

  it('rejects why.source "ac" without acIds', () => {
    const report = cloneFixture();
    block(report, "b1").why.acIds = [];
    const issues = issuesOf(report);
    expect(issues.some((i) => i.path === "blocks[0].why.acIds")).toBe(true);
  });

  it("rejects an unknown AC id", () => {
    const report = cloneFixture();
    block(report, "b1").why.acIds = ["AC9"];
    const issues = issuesOf(report);
    expect(issues.some((i) => i.message.includes("AC9"))).toBe(true);
  });

  it('rejects tests "in-mr" with no refs', () => {
    const report = cloneFixture();
    block(report, "b1").tests.refs = [];
    const issues = issuesOf(report);
    expect(issues.some((i) => i.path === "blocks[0].tests.refs")).toBe(true);
  });

  it("rejects an in-mr ref to a file not in the MR", () => {
    const report = cloneFixture();
    block(report, "b1").tests.refs = [
      { path: "src/elsewhere.test.ts", line: 1, inMr: true },
    ];
    const issues = issuesOf(report);
    expect(issues.some((i) => i.message.includes("src/elsewhere.test.ts"))).toBe(true);
  });

  it('rejects why.source "ticket" when the ticket was not read', () => {
    const report = cloneFixture();
    report.ticket = {
      status: "not-readable",
      key: "PROJ-123",
      acSource: "none",
      acs: [],
    };
    report.blocks.forEach((b) => (b.why = { source: "none", acIds: [], text: "" }));
    report.groups.forEach((g) => (g.acIds = []));
    block(report, "b6").why = { source: "ticket", acIds: [], text: "made up" };
    const issues = issuesOf(report);
    expect(
      issues.some(
        (i) => i.path === "blocks[5].why.source" && i.message.includes("ticket"),
      ),
    ).toBe(true);
  });

  it('rejects why.source "figma" when Figma was not read', () => {
    const report = cloneFixture();
    block(report, "b6").why = { source: "figma", acIds: [], text: "Frame 1" };
    const issues = issuesOf(report);
    expect(
      issues.some(
        (i) => i.path === "blocks[5].why.source" && i.message.includes("Figma"),
      ),
    ).toBe(true);
  });

  it('rejects why.source "mr" when the MR has no description', () => {
    const report = cloneFixture();
    report.mr.description = "  ";
    block(report, "b6").why = { source: "mr", acIds: [], text: "quoted" };
    const issues = issuesOf(report);
    expect(
      issues.some(
        (i) => i.path === "blocks[5].why.source" && i.message.includes("description"),
      ),
    ).toBe(true);
  });

  it("rejects a range path that is not in files", () => {
    const report = cloneFixture();
    block(report, "b1").ranges[0]!.path = "src/missing.ts";
    const issues = issuesOf(report);
    expect(issues.some((i) => i.message.includes("src/missing.ts"))).toBe(true);
  });

  it("reports schema problems with their path", () => {
    const report = cloneFixture() as unknown as { blocks: { what: string }[] };
    report.blocks[0]!.what = "";
    const issues = issuesOf(report);
    expect(issues.some((i) => i.path === "blocks[0].what")).toBe(true);
  });

  describe("commit views", () => {
    const C1 = "11a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4";

    it("checks every commit's blocks against that commit's files", () => {
      const report = cloneFixture();
      report.commits[0]!.blocks[0]!.ranges[0]!.new = { start: 1, end: 99 };
      const issues = issuesOf(report);
      expect(issues).toContainEqual({
        path: "commits[11a2b3c].blocks[0].ranges[0].new",
        message: "ends at line 99 but src/export/exportCsv.ts has 6 lines",
      });
    });

    it("rejects a commit block that cites a file from another commit", () => {
      const report = cloneFixture();
      report.commits[0]!.blocks[0]!.ranges[0]!.path = "src/utils/format.ts";
      const issues = issuesOf(report);
      expect(
        issues.some(
          (i) =>
            i.path === "commits[11a2b3c].blocks[0].ranges[0].path" &&
            i.message.includes("not a file in this commit"),
        ),
      ).toBe(true);
    });

    it("rejects duplicate commits", () => {
      const report = cloneFixture();
      report.commits[2]!.sha = C1;
      expect(issuesOf(report).some((i) => i.message.includes("duplicate commit"))).toBe(
        true,
      );
    });

    it('lets a commit\'s own notes cite "commit" without naming it', () => {
      const result = validateReport(fixtureReport);
      expect(result.ok).toBe(true);
    });

    it('requires whole-MR notes citing "commit" to name a commit of this MR', () => {
      const report = cloneFixture();
      block(report, "b6").why = {
        source: "commit",
        acIds: [],
        text: "Also renames the constants file.",
      };
      expect(issuesOf(report).some((i) => i.path === "blocks[5].why.commit")).toBe(true);

      block(report, "b6").why.commit = "ffffffffffffffffffffffffffffffffffffffff";
      expect(
        issuesOf(report).some((i) => i.message.includes("not a commit of this MR")),
      ).toBe(true);

      block(report, "b6").why.commit = C1;
      expect(validateReport(report).ok).toBe(true);
    });
  });
});
