// @vitest-environment node
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  statSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { FileEntry, Mr } from "../../src/report/schema";
import { type Runner, runCommand } from "../run";
import { CollectError, collectSnapshot } from "./collect";

let root: string;
let repo: string;
let reportsDir: string;
let baseSha: string;
let headSha: string;

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
}

function write(path: string, content: string | Buffer) {
  const file = join(repo, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function glabJson(overrides: Record<string, unknown> = {}) {
  return {
    iid: 7,
    title: "PROJ-7 Export expenses",
    description: "Design: https://www.figma.com/design/AbC/Expenses?node-id=1-2",
    source_branch: "feature/x",
    target_branch: "main",
    web_url: "https://gitlab.com/group/sample-app/-/merge_requests/7",
    author: { username: "dev.example" },
    diff_refs: { base_sha: baseSha, head_sha: headSha, start_sha: baseSha },
    ...overrides,
  };
}

function runnerWith(glab: () => { code: number; stdout: string }): Runner {
  return async (cmd, args, opts) => {
    if (cmd === "glab") return { ...glab(), stderr: "" };
    return runCommand(cmd, args, opts);
  };
}

const okRunner = () =>
  runnerWith(() => ({ code: 0, stdout: JSON.stringify(glabJson()) }));
const now = () => new Date("2026-11-11T12:34:56Z");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mr-report-collect-"));
  repo = join(root, "repo");
  reportsDir = join(root, "reports");
  mkdirSync(repo);
  git("init", "-q", "-b", "main");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  git("config", "commit.gpgsign", "false");
  git("remote", "add", "origin", "git@gitlab.com:group/sample-app.git");

  write("a.ts", "one\ntwo\nthree\n");
  write("gone.ts", "x\ny\n");
  write("old name#1.ts", "export const LIMIT = 100;\nexport const SIZE = 20;\n");
  write("package-lock.json", '{\n  "lockfileVersion": 3\n}\n');
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  baseSha = git("rev-parse", "HEAD");

  git("checkout", "-q", "-b", "feature/x");
  write("a.ts", "one\n2\nthree\nfour\n");
  git("rm", "-q", "gone.ts");
  mkdirSync(join(repo, "dir"));
  git("mv", "old name#1.ts", "dir/new name#1.ts");
  write("img.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 1, 2]));
  write("package-lock.json", '{\n  "lockfileVersion": 3,\n  "packages": {}\n}\n');
  git("add", "-A");
  git("commit", "-q", "-m", "head");
  headSha = git("rev-parse", "HEAD");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("collectSnapshot", () => {
  it("writes the snapshot: mr.json, files.json, diff.patch and file contents", async () => {
    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run: okRunner(),
      now,
    });

    expect(result.snapshotId).toMatch(/^\d{8}T\d{6}Z-[0-9a-f]{7}$/);
    expect(result.snapshotId).toBe(`20261111T123456Z-${headSha.slice(0, 7)}`);
    expect(result.snapshotDir).toBe(
      join(reportsDir, "group--sample-app", "mr-7", result.snapshotId),
    );
    expect(statSync(reportsDir).mode & 0o777).toBe(0o700);
    expect(result).toMatchObject({
      project: "group--sample-app",
      iid: 7,
      title: "PROJ-7 Export expenses",
      url: "https://gitlab.com/group/sample-app/-/merge_requests/7",
      ticketKey: "PROJ-7",
      figmaLinks: ["https://www.figma.com/design/AbC/Expenses?node-id=1-2"],
      fileCount: 5,
    });

    const mr = JSON.parse(
      readFileSync(join(result.snapshotDir, "mr.json"), "utf8"),
    ) as Mr;
    expect(mr).toEqual({
      project: "group--sample-app",
      iid: 7,
      title: "PROJ-7 Export expenses",
      url: "https://gitlab.com/group/sample-app/-/merge_requests/7",
      author: "dev.example",
      sourceBranch: "feature/x",
      targetBranch: "main",
      baseSha,
      headSha,
      description: "Design: https://www.figma.com/design/AbC/Expenses?node-id=1-2",
    });

    const files = JSON.parse(
      readFileSync(join(result.snapshotDir, "files.json"), "utf8"),
    ) as FileEntry[];
    const byPath = new Map(files.map((f) => [f.path, f]));

    expect(byPath.get("a.ts")).toEqual({
      path: "a.ts",
      status: "modified",
      kind: "text",
      oldLineCount: 3,
      newLineCount: 4,
      changes: [
        { old: { start: 2, end: 2 }, new: { start: 2, end: 2 } },
        { new: { start: 4, end: 4 } },
      ],
      uncovered: [],
      noNote: false,
    });
    expect(byPath.get("gone.ts")).toMatchObject({
      status: "deleted",
      oldLineCount: 2,
      newLineCount: 0,
      changes: [{ old: { start: 1, end: 2 } }],
    });
    expect(byPath.get("dir/new name#1.ts")).toMatchObject({
      status: "renamed",
      oldPath: "old name#1.ts",
      changes: [],
    });
    expect(byPath.get("img.png")).toMatchObject({
      status: "added",
      kind: "binary",
      changes: [],
    });
    expect(byPath.get("package-lock.json")).toMatchObject({
      status: "modified",
      kind: "generated",
    });

    const filesDir = join(result.snapshotDir, "files");
    expect(readFileSync(join(filesDir, "new", "dir", "new name#1.ts"), "utf8")).toContain(
      "SIZE = 20",
    );
    expect(existsSync(join(filesDir, "old", "old name#1.ts"))).toBe(true);
    expect(readFileSync(join(filesDir, "old", "gone.ts"), "utf8")).toBe("x\ny\n");
    expect(existsSync(join(filesDir, "new", "gone.ts"))).toBe(false);
    expect(existsSync(join(filesDir, "new", "img.png"))).toBe(false);
    expect(readFileSync(join(filesDir, "new", "a.ts"), "utf8")).toBe(
      "one\n2\nthree\nfour\n",
    );
    expect(readFileSync(join(result.snapshotDir, "diff.patch"), "utf8")).toContain(
      "+four",
    );
  });

  it("shell-quotes branch names in the command it suggests", async () => {
    const notFetched = "cafecafecafecafecafecafecafecafecafecafe";
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({
          source_branch: "feature/$(id)",
          diff_refs: { base_sha: baseSha, head_sha: notFetched },
        }),
      ),
    }));
    await expect(
      collectSnapshot({ repoDir: repo, target: "!7", reportsDir, run, now }),
    ).rejects.toThrow("Run: git fetch origin 'feature/$(id)'");
  });

  it("makes an existing reports directory private", async () => {
    mkdirSync(reportsDir);
    chmodSync(reportsDir, 0o755);
    await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run: okRunner(),
      now,
    });
    expect(statSync(reportsDir).mode & 0o777).toBe(0o700);
  });

  it("accepts the MR as a URL of the same project", async () => {
    const result = await collectSnapshot({
      repoDir: repo,
      target: "https://gitlab.com/group/sample-app/-/merge_requests/7/diffs",
      reportsDir,
      run: okRunner(),
      now,
    });
    expect(result.iid).toBe(7);
  });

  it("stops when the URL points at a different project", async () => {
    await expect(
      collectSnapshot({
        repoDir: repo,
        target: "https://gitlab.com/other/thing/-/merge_requests/7",
        reportsDir,
        run: okRunner(),
        now,
      }),
    ).rejects.toThrow(
      "The URL points at a different project than this repository's origin. Run the skill from that project's checkout.",
    );
    expect(existsSync(reportsDir)).toBe(false);
  });

  it("works from a checkout on any other commit, reading the MR from git", async () => {
    git("checkout", "-q", "main"); // e.g. a worktree branched off the target
    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run: okRunner(),
      now,
    });
    const files = JSON.parse(
      readFileSync(join(result.snapshotDir, "files.json"), "utf8"),
    ) as FileEntry[];
    expect(files.map((f) => f.path).sort()).toEqual([
      "a.ts",
      "dir/new name#1.ts",
      "gone.ts",
      "img.png",
      "package-lock.json",
    ]);
    expect(readFileSync(join(result.snapshotDir, "files", "new", "a.ts"), "utf8")).toBe(
      "one\n2\nthree\nfour\n",
    );
    expect(result).toMatchObject({ headSha });
  });

  it("ignores local edits in the working tree", async () => {
    write("a.ts", "dirty\n");
    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run: okRunner(),
      now,
    });
    expect(readFileSync(join(result.snapshotDir, "files", "new", "a.ts"), "utf8")).toBe(
      "one\n2\nthree\nfour\n",
    );
  });

  it("says how to fetch an MR head that is not in the local repository", async () => {
    const notFetched = "cafecafecafecafecafecafecafecafecafecafe";
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({ diff_refs: { base_sha: baseSha, head_sha: notFetched } }),
      ),
    }));
    await expect(
      collectSnapshot({ repoDir: repo, target: "!7", reportsDir, run, now }),
    ).rejects.toThrow(
      "MR !7 is at cafecaf, which is not in your local repository. Run: git fetch origin feature/x",
    );
  });

  it("takes generated-file markers from the MR's .gitattributes, not the working tree's", async () => {
    write(".gitattributes", "gen.ts linguist-generated\n");
    write("gen.ts", "export const generated = true;\n");
    git("add", "-A");
    git("commit", "-q", "-m", "add generated file");
    const head = git("rev-parse", "HEAD");
    git("checkout", "-q", "main"); // the working tree has no .gitattributes
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({ diff_refs: { base_sha: baseSha, head_sha: head } }),
      ),
    }));
    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run,
      now,
    });
    const files = JSON.parse(
      readFileSync(join(result.snapshotDir, "files.json"), "utf8"),
    ) as FileEntry[];
    expect(files.find((f) => f.path === "gen.ts")?.kind).toBe("generated");
  });

  it("stops when the base commit is missing locally", async () => {
    const missing = "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef";
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({ diff_refs: { base_sha: missing, head_sha: headSha } }),
      ),
    }));
    await expect(
      collectSnapshot({ repoDir: repo, target: "!7", reportsDir, run, now }),
    ).rejects.toThrow(
      "Base commit deadbee is not in your local repository. Run: git fetch origin main",
    );
    expect(existsSync(reportsDir)).toBe(false);
  });

  // merge-tree --write-tree (2.38) and check-attr --source (2.40) quietly
  // misbehave on older git: merges from main would not be hidden.
  const withGitVersion = (version: string): Runner => {
    const inner = okRunner();
    return async (cmd, args, opts) =>
      cmd === "git" && args[0] === "--version"
        ? { code: 0, stdout: `git version ${version}\n`, stderr: "" }
        : inner(cmd, args, opts);
  };

  it("stops on git older than 2.40 instead of producing a wrong snapshot", async () => {
    for (const version of ["2.34.1", "2.39.5 (Apple Git-154)"]) {
      await expect(
        collectSnapshot({
          repoDir: repo,
          target: "!7",
          reportsDir,
          run: withGitVersion(version),
          now,
        }),
      ).rejects.toThrow(
        `mr-report needs git 2.40 or newer; this is git ${version.split(" ")[0]}. Update git and run collect again.`,
      );
    }
    expect(existsSync(reportsDir)).toBe(false);
  });

  it("accepts git 2.40", async () => {
    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run: withGitVersion("2.40.0"),
      now,
    });
    expect(result.headSha).toBe(headSha);
  });

  it("stops when glab cannot read the MR", async () => {
    const run = runnerWith(() => ({ code: 1, stdout: "" }));
    await expect(
      collectSnapshot({ repoDir: repo, target: "!7", reportsDir, run, now }),
    ).rejects.toThrow(
      "Could not read MR !7 with glab: the MR does not exist in this project, or glab is not logged in (check with: glab auth status; log in with: glab auth login).",
    );
    expect(existsSync(reportsDir)).toBe(false);
  });

  it("says so when glab is not installed", async () => {
    // runCommand reports a missing binary as exit code 127.
    const run = runnerWith(() => ({ code: 127, stdout: "" }));
    await expect(
      collectSnapshot({ repoDir: repo, target: "!7", reportsDir, run, now }),
    ).rejects.toThrow(
      "glab (the GitLab CLI) is not installed or not on PATH. Install it from https://gitlab.com/gitlab-org/cli, then run: glab auth login",
    );
    expect(existsSync(reportsDir)).toBe(false);
  });

  it("rejects a target that is not an MR reference", async () => {
    await expect(
      collectSnapshot({
        repoDir: repo,
        target: "nope",
        reportsDir,
        run: okRunner(),
        now,
      }),
    ).rejects.toThrow(CollectError);
  });

  it("snapshots every commit with its own diff, and flags merges from the target", async () => {
    // main moves on; the feature merges it in, then adds another commit.
    git("checkout", "-q", "main");
    write("main-only.txt", "from main\n");
    git("add", "-A");
    git("commit", "-q", "-m", "main moves on");
    git("checkout", "-q", "feature/x");
    git("merge", "-q", "--no-edit", "main");
    write("later.ts", "export const later = 1;\n");
    git("add", "-A");
    git("commit", "-q", "-m", "Add later.ts\n\nSecond feature commit.");
    const firstCommit = headSha;
    const merge = git("rev-parse", "HEAD~1");
    const newHead = git("rev-parse", "HEAD");
    const newBase = git("merge-base", "main", "feature/x");
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({ diff_refs: { base_sha: newBase, head_sha: newHead } }),
      ),
    }));

    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run,
      now,
    });
    expect(result.commits).toEqual([
      { sha: firstCommit, title: "head", fromTarget: false, fileCount: 5 },
      {
        sha: merge,
        title: "Merge branch 'main' into feature/x",
        fromTarget: true,
        fileCount: 0,
      },
      { sha: newHead, title: "Add later.ts", fromTarget: false, fileCount: 1 },
    ]);

    const commits = JSON.parse(
      readFileSync(join(result.snapshotDir, "commits.json"), "utf8"),
    ) as {
      sha: string;
      parents: string[];
      message: string;
      author: string;
      isMerge: boolean;
    }[];
    expect(commits.map((c) => c.isMerge)).toEqual([false, true, false]);
    expect(commits[1]?.parents).toHaveLength(2);
    expect(commits[2]).toMatchObject({
      parents: [merge],
      message: "Add later.ts\n\nSecond feature commit.",
      author: "Test",
    });

    const own = (sha: string) =>
      JSON.parse(
        readFileSync(join(result.snapshotDir, "commits", sha, "files.json"), "utf8"),
      ) as FileEntry[];
    expect(own(newHead).map((f) => [f.path, f.status])).toEqual([["later.ts", "added"]]);
    // A clean merge changed nothing of its own beyond the automatic merge.
    expect(own(merge)).toEqual([]);
    expect(
      readFileSync(
        join(result.snapshotDir, "commits", newHead, "files", "new", "later.ts"),
        "utf8",
      ),
    ).toBe("export const later = 1;\n");
    expect(
      readFileSync(join(result.snapshotDir, "commits", newHead, "diff.patch"), "utf8"),
    ).toContain("+export const later = 1;");

    // The whole-MR view still diffs base..head: main's own change is not in it.
    const files = JSON.parse(
      readFileSync(join(result.snapshotDir, "files.json"), "utf8"),
    ) as FileEntry[];
    expect(files.map((f) => f.path)).toContain("later.ts");
    expect(files.map((f) => f.path)).not.toContain("main-only.txt");
  });

  it("does not hide a merge from main that also changes something of its own", async () => {
    git("checkout", "-q", "main");
    write("main-only.txt", "from main\n");
    git("add", "-A");
    git("commit", "-q", "-m", "main moves on");
    git("checkout", "-q", "feature/x");
    git("merge", "-q", "--no-commit", "--no-ff", "main");
    write("a.ts", "slipped into the merge\n");
    git("add", "-A");
    git("commit", "-q", "--no-edit");
    const merge = git("rev-parse", "HEAD");
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({
          diff_refs: {
            base_sha: git("merge-base", "main", "feature/x"),
            head_sha: merge,
          },
        }),
      ),
    }));
    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run,
      now,
    });
    expect(result.commits.find((c) => c.sha === merge)).toMatchObject({
      fromTarget: false,
    });
    // The merge's view is only what the merge itself did, not all of main.
    expect(ownFiles(result.snapshotDir, merge).map((f) => f.path)).toEqual(["a.ts"]);
  });

  it("does not let rename detection hide a deletion inside a merge", async () => {
    // main adds y.ts with exactly a.ts's content; the merge deletes a.ts.
    git("checkout", "-q", "main");
    write("y.ts", readFileSync(join(repo, "a.ts")));
    git("add", "-A");
    git("commit", "-q", "-m", "main adds y.ts");
    git("checkout", "-q", "feature/x");
    git("merge", "-q", "--no-commit", "--no-ff", "main");
    git("rm", "-q", "a.ts");
    git("commit", "-q", "--no-edit");
    const merge = git("rev-parse", "HEAD");
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({
          diff_refs: {
            base_sha: git("merge-base", "main", "feature/x"),
            head_sha: merge,
          },
        }),
      ),
    }));
    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run,
      now,
    });
    expect(result.commits.find((c) => c.sha === merge)).toMatchObject({
      fromTarget: false,
    });
  });

  it("does not hide a merge that reverts the branch's own work to main's version", async () => {
    git("checkout", "-q", "main");
    write("main-only.txt", "from main\n");
    git("add", "-A");
    git("commit", "-q", "-m", "main moves on");
    git("checkout", "-q", "feature/x");
    git("merge", "-q", "--no-commit", "--no-ff", "main");
    git("checkout", "main", "--", "a.ts"); // undo the feature's change to a.ts
    git("commit", "-q", "--no-edit");
    const merge = git("rev-parse", "HEAD");
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({
          diff_refs: {
            base_sha: git("merge-base", "main", "feature/x"),
            head_sha: merge,
          },
        }),
      ),
    }));
    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run,
      now,
    });
    expect(result.commits.find((c) => c.sha === merge)).toMatchObject({
      fromTarget: false,
    });
  });

  /** Builds a merge of main into feature/x; `tweak` runs before the merge commit. */
  async function mergeMain(
    mainChanges: () => void,
    tweak: () => void,
    strategy: string[] = [],
  ) {
    git("checkout", "-q", "main");
    mainChanges();
    git("add", "-A");
    git("commit", "-q", "-m", "main moves on");
    git("checkout", "-q", "feature/x");
    try {
      git("merge", "-q", "--no-commit", "--no-ff", ...strategy, "main");
    } catch {
      // a conflict: the tweak resolves it
    }
    tweak();
    git("add", "-A");
    git("commit", "-q", "--no-edit");
    const merge = git("rev-parse", "HEAD");
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({
          diff_refs: {
            base_sha: git("merge-base", "main", "feature/x"),
            head_sha: merge,
          },
        }),
      ),
    }));
    const result = await collectSnapshot({
      repoDir: repo,
      target: "!7",
      reportsDir,
      run,
      now,
    });
    return { merge, result, commit: result.commits.find((c) => c.sha === merge) };
  }

  it("shows a merge that drops one of main's changes, and only that drop", async () => {
    const { merge, result, commit } = await mergeMain(
      () => {
        write("security-fix.txt", "fix\n");
        write("m.txt", "m\n");
      },
      () => git("rm", "-q", "-f", "security-fix.txt"),
    );
    expect(commit).toMatchObject({ fromTarget: false });
    expect(ownFiles(result.snapshotDir, merge).map((f) => [f.path, f.status])).toEqual([
      ["security-fix.txt", "deleted"],
    ]);
  });

  it("shows how a conflict was resolved", async () => {
    const { merge, result, commit } = await mergeMain(
      () => write("a.ts", "main's version\n"),
      () => git("checkout", "--ours", "--", "a.ts"),
    );
    expect(commit).toMatchObject({ fromTarget: false });
    expect(ownFiles(result.snapshotDir, merge).map((f) => f.path)).toEqual(["a.ts"]);
    const before = readFileSync(
      join(result.snapshotDir, "commits", merge, "files", "old", "a.ts"),
      "utf8",
    );
    expect(before).toContain("<<<<<<<");
  });

  it("shows a merge committed with its conflict markers unresolved", async () => {
    const { merge, result, commit } = await mergeMain(
      () => write("a.ts", "main's version\n"),
      () => {
        // Commit exactly what an automatic merge of the two commits produces,
        // markers and labels included.
        let out: string;
        try {
          out = git(
            "merge-tree",
            "--write-tree",
            "--no-messages",
            git("rev-parse", "HEAD"),
            git("rev-parse", "main"),
          );
        } catch (error) {
          out = String((error as { stdout: string }).stdout); // exit 1: conflicts
        }
        const tree = out.split("\n")[0] ?? "";
        write("a.ts", execFileSync("git", ["show", `${tree}:a.ts`], { cwd: repo }));
      },
    );
    expect(git("show", `${merge}:a.ts`)).toContain("<<<<<<<");
    expect(commit).toMatchObject({ fromTarget: false });
    expect(ownFiles(result.snapshotDir, merge).map((f) => f.path)).toContain("a.ts");
  });

  it("shows a merge that keeps the branch's side of everything (-s ours)", async () => {
    const { commit } = await mergeMain(
      () => write("a.ts", "main's version\n"),
      () => undefined,
      ["-s", "ours"],
    );
    expect(commit).toMatchObject({ fromTarget: false });
  });

  it("hides a clean merge even when both sides touched the same file", async () => {
    const lines = (n: number, edit: Record<number, string> = {}) =>
      Array.from({ length: n }, (_, i) => edit[i + 1] ?? `line ${i + 1}`).join("\n") +
      "\n";
    // shared.txt reaches both sides first; then each side edits a distant line.
    git("checkout", "-q", "main");
    write("shared.txt", lines(10));
    git("add", "-A");
    git("commit", "-q", "-m", "add shared.txt");
    git("checkout", "-q", "feature/x");
    git("merge", "-q", "--no-edit", "main");
    write("shared.txt", lines(10, { 2: "feature edit" }));
    git("add", "-A");
    git("commit", "-q", "-m", "feature edits shared.txt");
    const { merge, result, commit } = await mergeMain(
      () => write("shared.txt", lines(10, { 9: "main edit" })),
      () => undefined,
    );
    expect(git("show", `${merge}:shared.txt`)).toContain("feature edit");
    expect(git("show", `${merge}:shared.txt`)).toContain("main edit");
    expect(commit).toMatchObject({ fromTarget: true });
    expect(ownFiles(result.snapshotDir, merge)).toEqual([]);
  });

  it("leaves the repository's object store untouched", async () => {
    git("checkout", "-q", "main");
    write("main-only.txt", "from main\n");
    git("add", "-A");
    git("commit", "-q", "-m", "main moves on");
    git("checkout", "-q", "feature/x");
    git("merge", "-q", "--no-edit", "main");
    const merge = git("rev-parse", "HEAD");
    const before = git("count-objects", "-v");
    const run = runnerWith(() => ({
      code: 0,
      stdout: JSON.stringify(
        glabJson({
          diff_refs: {
            base_sha: git("merge-base", "main", "feature/x"),
            head_sha: merge,
          },
        }),
      ),
    }));
    await collectSnapshot({ repoDir: repo, target: "!7", reportsDir, run, now });
    expect(git("count-objects", "-v")).toBe(before);
  });
});

function ownFiles(snapshotDir: string, sha: string): FileEntry[] {
  return JSON.parse(
    readFileSync(join(snapshotDir, "commits", sha, "files.json"), "utf8"),
  ) as FileEntry[];
}
