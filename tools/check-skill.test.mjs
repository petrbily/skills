import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkSkill } from "./check-skill.mjs";

const script = fileURLToPath(new URL("./check-skill.mjs", import.meta.url));
let root;
let dir;
const put = (path, content) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
};
const SKILL = "---\nname: demo\ndescription: A demo skill.\n---\n\n# demo\n";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "check-skill-"));
  // The folder name must match the skill's name.
  dir = join(root, "demo");
  mkdirSync(dir);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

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

  it("rejects an empty name", async () => {
    put("SKILL.md", "---\nname:\ndescription: A demo skill.\n---\n");
    expect(await checkSkill(dir)).toEqual([
      {
        path: "SKILL.md",
        problem: "SKILL.md is missing name or description frontmatter",
      },
    ]);
  });

  it("requires the name to match the folder name", async () => {
    put("SKILL.md", "---\nname: other\ndescription: A demo skill.\n---\n");
    expect(await checkSkill(dir)).toEqual([
      {
        path: "SKILL.md",
        problem: 'SKILL.md name "other" does not match the folder name "demo"',
      },
    ]);
  });

  it("flags a symlinked folder", async () => {
    put("SKILL.md", SKILL);
    mkdirSync(join(root, "elsewhere"));
    symlinkSync(join(root, "elsewhere"), join(dir, "assets"));
    expect(await checkSkill(dir)).toEqual([{ path: "assets", problem: "is a symlink" }]);
  });
});

describe("check-skill CLI", () => {
  const cli = (scriptPath, ...args) =>
    spawnSync(process.execPath, [scriptPath, ...args], { encoding: "utf8" });

  it("exits 0 and counts the files of a good skill", () => {
    put("SKILL.md", SKILL);
    const result = cli(script, dir);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("ok: 1 files\n");
  });

  it("exits 1 and lists the problems of a bad skill", () => {
    put("SKILL.md", SKILL);
    put("font.woff2", "binary");
    const result = cli(script, dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toBe("font.woff2: is not an allowed text file type\n");
  });

  it("exits 2 without a folder", () => {
    expect(cli(script).status).toBe(2);
  });

  // Node resolves symlinks for the main module, so a check comparing
  // import.meta.url with argv[1] would skip the check and exit 0.
  it("still fails a bad skill when run through a symlink", () => {
    put("SKILL.md", SKILL);
    put("font.woff2", "binary");
    const linked = join(root, "check-skill.mjs");
    symlinkSync(script, linked);
    expect(cli(linked, dir).status).toBe(1);
  });
});
