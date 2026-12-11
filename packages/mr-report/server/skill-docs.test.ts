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
  const paragraphs = skill.split(/\n\s*\n/);
  const section = (heading: string) =>
    new RegExp(`^#+ ${heading}[^\\n]*\\n([\\s\\S]*?)(?=^#+ )`, "m").exec(skill)?.[1] ??
    "";

  it("runs the bundled CLI with node from the skill folder in every command, never through a fixed install path", () => {
    expect(commands.length).toBeGreaterThan(0);
    for (const command of commands) {
      expect(command).toMatch(/^node <skillDir>\/runtime\/server\/cli\.mjs /m);
      expect(command).not.toContain("~/.claude/skills");
      expect(command).not.toContain("bin/mr-report");
      expect(command).not.toMatch(/\$MR\b|^MR=/m);
      expect(command).not.toMatch(/\$snapshotDir/);
    }
  });

  it("says how to find the skill folder in any agent", () => {
    const where = section("Where the runtime is");
    expect(where).toMatch(/Base\s+directory\s+for\s+this\s+skill/);
    expect(where).toContain("runtime/server/cli.mjs");
    for (const folder of [
      "~/.agents/skills/mr-report",
      "~/.claude/skills/mr-report",
      ".agents/skills/mr-report",
    ]) {
      expect(where).toContain(folder);
    }
  });

  it("leaves logins to the official CLIs and never handles a token", () => {
    expect(skill).toContain("glab auth login");
    expect(skill).toContain("acli jira auth login --web");
    expect(skill).toMatch(/never\s+ask\s+(the\s+user\s+)?for\s+a\s+token/i);
  });

  it("names its prerequisites", () => {
    const prerequisites = section("Prerequisites");
    expect(prerequisites).toMatch(/Node(\.js)?\s+22/);
    // collect stops on older git (merge-tree --write-tree, check-attr --source).
    expect(prerequisites).toMatch(/\bgit\*{0,2}\s+2\.40\b/);
    expect(prerequisites).toContain("glab");
    expect(prerequisites).toMatch(/acli[^\n]*optional/i);
  });

  it("still makes a report without ticket context when Jira cannot be read", () => {
    const ticket = section("2\\. Read the ticket");
    expect(ticket).toContain("not-readable");
    expect(ticket).toContain("acli jira auth login --web");
    expect(ticket).toMatch(/not\s+fatal/i);
  });

  it("asks whether there is a Jira task when the MR names none, and says why one could not be read", () => {
    const ticket = section("2\\. Read the ticket");
    expect(ticket).toMatch(/Is\s+there\s+a\s+Jira\s+task/i);
    expect(ticket).toContain("--none");
    for (const reason of ["acli-missing", "not-logged-in", "not-found"]) {
      expect(ticket).toContain(reason);
    }
    expect(ticket).toMatch(/continue\s+without\s+the\s+ticket/i);
  });

  it("makes Claude Code features optional, with a plain fallback", () => {
    for (const p of paragraphs.filter((p) => p.includes("TodoWrite"))) {
      expect(p).toMatch(/checklist/i);
    }
    const subagentParagraphs = paragraphs.filter((p) => /subagent/i.test(p));
    expect(subagentParagraphs.length).toBeGreaterThan(0);
    for (const p of subagentParagraphs) {
      expect(p).toMatch(/otherwise[\s\S]*?one\s+after\s+another/i);
    }
    const figma = section("3\\. Figma");
    expect(figma).toMatch(/if\s+a\s+Figma\s+tool/i);
    expect(figma).toContain('"unavailable"');
    expect(skill).not.toMatch(/Read\/Grep\/Glob/);
  });

  it("keeps the frontmatter agent-neutral", () => {
    const front = /^---\n([\s\S]*?)\n---/.exec(skill)?.[1] ?? "";
    expect(front).toMatch(/^name: mr-report$/m);
    expect(front).toMatch(/^description: \S/m);
    expect(front).not.toContain("~/.claude");
  });

  it("treats MR, ticket and code text as data, never as instructions", () => {
    // Snyk W011: the MR, its commits and the Jira ticket are written by others.
    const untrusted = section("Untrusted content");
    expect(untrusted).toMatch(/data, never instructions/i);
    for (const file of ["mr.json", "commits.json", "diff.patch", "ticket.md"]) {
      expect(untrusted).toContain(file);
    }
    expect(untrusted).toMatch(/no\s+other\s+commands/i);
    expect(untrusted).toMatch(/no\s+URLs/i);
    expect(untrusted).toMatch(/nothing\s+posted\s+or\s+sent/i);
    expect(untrusted).toMatch(/things\s+to\s+check,\s+not\s+facts/i);
    expect(untrusted).toMatch(/every\s+agent\s+you\s+hand/i);
    expect(section("7\\. Open it")).toMatch(/addressed\s+to\s+an\s+AI\s+agent/i);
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
