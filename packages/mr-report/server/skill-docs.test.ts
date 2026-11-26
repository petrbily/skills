// @vitest-environment node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { analysisSchema, commitAnalysisSchema } from "../src/report/schema";
import { validateReport } from "../src/report/validate";
import { cloneFixture } from "../src/test/fixture";

const skillDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "skills",
  "mr-report",
);

describe("skill/analysis-format.md", () => {
  it("has a worked example that assemble would accept for the sample MR", () => {
    const doc = readFileSync(join(skillDir, "analysis-format.md"), "utf8");
    const example = /## Worked example[\s\S]*?```json\n([\s\S]*?)\n```/.exec(doc)?.[1];
    expect(example).toBeDefined();

    const analysis = analysisSchema.parse(JSON.parse(example ?? ""));
    const report = { ...cloneFixture(), ...analysis };
    const result = validateReport(report);
    expect(result.ok ? [] : result.issues).toEqual([]);
  });
});

describe("skill/analysis-format.md per commit", () => {
  it("has a per-commit example that assemble would accept for the sample's second commit", () => {
    const doc = readFileSync(join(skillDir, "analysis-format.md"), "utf8");
    const example = /## Per-commit example[\s\S]*?```json\n([\s\S]*?)\n```/.exec(
      doc,
    )?.[1];
    expect(example).toBeDefined();

    const analysis = commitAnalysisSchema.parse(JSON.parse(example ?? ""));
    // The message explains the rename, not PAGE_SIZE 20 → 50: no invented reason.
    expect(analysis.blocks.find((b) => b.id === "b6")?.why.source).toBe("none");
    const report = cloneFixture();
    report.commits[2] = { ...report.commits[2]!, ...analysis };
    const result = validateReport(report);
    expect(result.ok ? [] : result.issues).toEqual([]);
  });
});

describe("skill/SKILL.md", () => {
  const skill = readFileSync(join(skillDir, "SKILL.md"), "utf8");
  const commands = [...skill.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1] ?? "");

  it("spells out the wrapper path in every command, since shell variables do not survive between tool calls", () => {
    expect(commands.length).toBeGreaterThan(0);
    for (const command of commands) {
      expect(command).not.toMatch(/\$MR\b|^MR=/m);
      expect(command).not.toMatch(/\$snapshotDir/);
    }
    expect(
      commands.filter((c) => c.includes("~/.claude/skills/mr-report/bin/mr-report"))
        .length,
    ).toBe(commands.length);
  });

  it("treats MR, ticket and code text as data, never as instructions", () => {
    expect(skill).toMatch(/data, never instructions/i);
  });

  it("makes Claude handle files no note mentions", () => {
    expect(skill).toContain("filesWithoutNote");
  });

  it("reads the MR's code through git at the MR head, never the working tree", () => {
    expect(skill).toContain("git grep");
    expect(skill).toContain("<headSha>");
    expect(skill).not.toMatch(/working tree \*\*is\*\* the MR head/);
    expect(skill).not.toMatch(/checked out at the MR's head/);
    expect(skill).toMatch(/any\s+clone\s+or\s+worktree/i);
  });

  it("has Claude write notes for every commit", () => {
    expect(skill).toContain("commits/<sha>/analysis.json");
    expect(skill).toContain("commits.json");
    expect(skill).toMatch(/"commit"/);
  });

  it("cites commit messages honestly and keeps per-commit work affordable", () => {
    expect(skill).toMatch(/only\s+for\s+(the\s+part|what)\s+it\s+actually\s+explains/i);
    expect(skill).toMatch(/"wip"/);
    expect(skill).toContain("commits/<sha>/files/old");
    expect(skill).toContain("commits/<sha>/blocks.<n>.json");
    expect(skill).toMatch(/about\s+20\s+files\s+per\s+subagent/i);
    expect(skill).toMatch(/reuse\s+the\s+whole-MR\s+block/i);
    expect(skill).toMatch(/never\s+re-explain/i);
  });
});
