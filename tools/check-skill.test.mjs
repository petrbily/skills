import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkSkill } from "./check-skill.mjs";

let dir;
const put = (path, content) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
};
const SKILL = "---\nname: demo\ndescription: A demo skill.\n---\n\n# demo\n";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "check-skill-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("checkSkill", () => {
  it("accepts a skill made of small text files", async () => {
    put("SKILL.md", SKILL);
    put("runtime/web/assets/a.js", "console.log(1);\n");
    expect(await checkSkill(dir)).toEqual([]);
  });

  it("flags a file of 2,000,000 bytes or more", async () => {
    put("SKILL.md", SKILL);
    put("runtime/web/assets/big.js", "x".repeat(2_000_000));
    const problems = await checkSkill(dir);
    expect(problems).toEqual([
      {
        path: "runtime/web/assets/big.js",
        problem: "is 2000000 bytes or larger (2000000 bytes)",
      },
    ]);
  });

  it("flags file types that are not plain text", async () => {
    put("SKILL.md", SKILL);
    put("runtime/web/assets/font.woff2", "binary");
    expect(await checkSkill(dir)).toEqual([
      {
        path: "runtime/web/assets/font.woff2",
        problem: "is not an allowed text file type",
      },
    ]);
  });

  it("flags symlinks", async () => {
    put("SKILL.md", SKILL);
    put("real.md", "# real\n");
    symlinkSync(join(dir, "real.md"), join(dir, "link.md"));
    expect(await checkSkill(dir)).toContainEqual({
      path: "link.md",
      problem: "is a symlink",
    });
  });

  it("requires name and description in SKILL.md", async () => {
    put("SKILL.md", "---\nname: demo\n---\n\n# demo\n");
    expect(await checkSkill(dir)).toEqual([
      {
        path: "SKILL.md",
        problem: "SKILL.md is missing name or description frontmatter",
      },
    ]);
  });

  it("reports a missing SKILL.md", async () => {
    put("README.md", "# no skill\n");
    expect(await checkSkill(dir)).toEqual([{ path: ".", problem: "SKILL.md not found" }]);
  });
});
