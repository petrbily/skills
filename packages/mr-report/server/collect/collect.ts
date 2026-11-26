import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";

import type { CommitView, FileEntry, Mr } from "../../src/report/schema";
import { resolveInside, shellQuote } from "../paths";
import { type Runner, runBuffer, runCommand } from "../run";
import { findFigmaLinks } from "../ticket/links";
import { classifyFile } from "./classify";
import { countLines, parseHunks, parseNameStatusZ, parseNumstatBinaryZ } from "./diff";
import { CollectError } from "./errors";
import {
  findTicketKey,
  parseMrTarget,
  projectFromMrUrl,
  projectFromRemote,
} from "./target";

export { CollectError } from "./errors";

export type CollectOptions = {
  repoDir: string;
  target: string;
  reportsDir: string;
  run?: Runner;
  now?: () => Date;
};

export type CollectResult = {
  snapshotDir: string;
  snapshotId: string;
  project: string;
  iid: number;
  title: string;
  url: string;
  ticketKey: string | null;
  figmaLinks: string[];
  /** The MR's head commit: read the MR's code from git at this commit. */
  headSha: string;
  fileCount: number;
  commits: { sha: string; title: string; fromTarget: boolean; fileCount: number }[];
  warnings: string[];
};

/** The part of `glab mr view --output json` this tool relies on. */
const glabMrSchema = z.object({
  title: z.string(),
  description: z.string().nullish(),
  source_branch: z.string(),
  target_branch: z.string(),
  web_url: z.string(),
  author: z.object({ username: z.string() }).nullish(),
  diff_refs: z.object({ base_sha: z.string(), head_sha: z.string() }),
});

const short = (sha: string) => sha.slice(0, 7);

/** `2026-11-11T12:34:56.789Z` → `20261111T123456Z` */
function timestamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function sameMrUrl(a: string, b: string): boolean {
  const norm = (u: string) => {
    try {
      const url = new URL(u);
      return `${url.host}${url.pathname}`.replace(/\/+$/, "").toLowerCase();
    } catch {
      return u;
    }
  };
  return norm(a) === norm(b);
}

/**
 * Reads an MR's metadata with glab and its changes from the repository's git
 * objects (any clone or worktree, on any branch), and writes a snapshot
 * directory. Read-only towards the repository: every git
 * command here only inspects. All checks run before anything is written, so a
 * stop leaves no partial snapshot behind.
 */
export async function collectSnapshot(opts: CollectOptions): Promise<CollectResult> {
  const run = opts.run ?? runCommand;
  const now = opts.now ?? (() => new Date());
  const target = parseMrTarget(opts.target);

  // merge-tree --write-tree (2.38) and check-attr --source (2.40) fall back
  // quietly on older git, which would leave merges from main unhidden.
  const version = await run("git", ["--version"], { cwd: opts.repoDir });
  if (version.code !== 0) throw new CollectError("git is not installed or not on PATH.");
  const found = /git version (\d+)\.(\d+)[.\d]*/.exec(version.stdout);
  if (
    found &&
    (Number(found[1]) < 2 || (Number(found[1]) === 2 && Number(found[2]) < 40))
  ) {
    const shown = found[0].slice("git version ".length);
    throw new CollectError(
      `mr-report needs git 2.40 or newer; this is git ${shown}. Update git and run collect again.`,
    );
  }

  const top = await run("git", ["rev-parse", "--show-toplevel"], { cwd: opts.repoDir });
  if (top.code !== 0) throw new CollectError(`Not a git repository: ${opts.repoDir}`);
  const repo = top.stdout.trim();
  const git = (args: string[], input?: string) =>
    run("git", ["--literal-pathspecs", ...args], { cwd: repo, input });

  const origin = await git(["remote", "get-url", "origin"]);
  if (origin.code !== 0 || !origin.stdout.trim()) {
    throw new CollectError(
      "This repository has no 'origin' remote, so the project name cannot be derived.",
    );
  }

  const glabError = `Could not read MR !${target.iid} with glab: the MR does not exist in this project, or glab is not logged in (check with: glab auth status; log in with: glab auth login).`;
  const glab = await run("glab", ["mr", "view", String(target.iid), "--output", "json"], {
    cwd: repo,
  });
  // runCommand reports a missing binary as exit code 127.
  if (glab.code === 127) {
    throw new CollectError(
      "glab (the GitLab CLI) is not installed or not on PATH. Install it from https://gitlab.com/gitlab-org/cli, then run: glab auth login",
    );
  }
  if (glab.code !== 0) throw new CollectError(glabError);
  let mrJson: z.infer<typeof glabMrSchema>;
  try {
    mrJson = glabMrSchema.parse(JSON.parse(glab.stdout));
  } catch {
    throw new CollectError(glabError);
  }

  if (target.url && !sameMrUrl(target.url, mrJson.web_url)) {
    throw new CollectError(
      "The URL points at a different project than this repository's origin. Run the skill from that project's checkout.",
    );
  }

  const project = projectFromMrUrl(mrJson.web_url) ?? projectFromRemote(origin.stdout);
  const baseSha = mrJson.diff_refs.base_sha;
  const headSha = mrJson.diff_refs.head_sha;

  // Everything is read from git objects, so the folder can be any clone or
  // worktree of the project, on any commit, with or without local edits —
  // as long as the MR's commits have been fetched.
  const haveHead = (await git(["cat-file", "-e", `${headSha}^{commit}`])).code === 0;
  if (!haveHead) {
    throw new CollectError(
      `MR !${target.iid} is at ${short(headSha)}, which is not in your local repository. Run: git fetch origin ${shellQuote(mrJson.source_branch)}`,
    );
  }

  const base = await git(["cat-file", "-e", `${baseSha}^{commit}`]);
  if (base.code !== 0) {
    throw new CollectError(
      `Base commit ${short(baseSha)} is not in your local repository. Run: git fetch origin ${shellQuote(mrJson.target_branch)}`,
    );
  }

  // --- all checks passed; read the changes -----------------------------------
  const warnings: string[] = [];
  const show = (rev: string, path: string) =>
    runBuffer("git", ["show", `${rev}:${path}`], repo);
  const whole = await snapshotRange(git, show, baseSha, headSha, "", warnings);

  // Every commit of the MR, oldest first, each diffed against its first parent.
  const shas = (
    await git(["rev-list", "--reverse", "--topo-order", `${baseSha}..${headSha}`])
  ).stdout
    .split("\n")
    .filter(Boolean);
  const commits: CommitInfo[] = [];
  const commitSnapshots: Snapshot[] = [];
  // Automatic merges are computed into a throwaway object store, so the
  // repository under review is never written to.
  const scratch = await mkdtemp(join(tmpdir(), "mr-report-merge-"));
  const objects = resolve(
    repo,
    (await git(["rev-parse", "--git-path", "objects"])).stdout.trim(),
  );
  const mergeEnv = {
    GIT_OBJECT_DIRECTORY: scratch,
    GIT_ALTERNATE_OBJECT_DIRECTORIES: objects,
  };
  const gitMerge: Git = (args, input) =>
    run("git", ["--literal-pathspecs", ...args], { cwd: repo, input, env: mergeEnv });
  const showMerge = (rev: string, path: string) =>
    runBuffer("git", ["show", `${rev}:${path}`], repo, mergeEnv);
  try {
    for (const sha of shas) {
      const raw = (
        await git(["show", "-s", "--format=%H%x00%P%x00%an%x00%aI%x00%B", sha])
      ).stdout;
      const [, parentList = "", author = "", authoredAt = "", ...body] = raw.split("\0");
      const message = body.join("\0").replace(/\s+$/, "");
      const parents = parentList.split(" ").filter(Boolean);
      const isMerge = parents.length > 1;
      const merge = isMerge
        ? await compareWithAutoMerge(gitMerge, git, sha, parents, baseSha)
        : null;
      const fromTarget = merge?.fromTarget ?? false;
      commits.push({
        sha,
        parents,
        title: message.split("\n")[0] ?? "",
        message,
        author,
        authoredAt,
        isMerge,
        fromTarget,
        diffAgainst: merge?.autoTree ? "auto-merge" : "parent",
      });
      // A merge shows only what it changed itself: its result compared with the
      // automatic merge of its parents (conflict markers included). Anything
      // else is diffed against its first parent.
      commitSnapshots.push(
        merge?.autoTree
          ? await snapshotRange(
              gitMerge,
              showMerge,
              merge.autoTree,
              sha,
              `commits/${sha}/`,
              warnings,
            )
          : await snapshotRange(
              git,
              show,
              parents[0] ?? EMPTY_TREE,
              sha,
              `commits/${sha}/`,
              warnings,
            ),
      );
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }

  const snapshotId = `${timestamp(now())}-${short(headSha)}`;
  const snapshotDir = join(opts.reportsDir, project, `mr-${target.iid}`, snapshotId);
  const description = mrJson.description ?? "";
  const mr: Mr = {
    project,
    iid: target.iid,
    title: mrJson.title,
    url: mrJson.web_url,
    author: mrJson.author?.username ?? "",
    sourceBranch: mrJson.source_branch,
    targetBranch: mrJson.target_branch,
    baseSha,
    headSha,
    description,
  };

  // Reports hold client code: keep newly created directories private.
  await mkdir(snapshotDir, { recursive: true, mode: 0o700 });
  await chmod(opts.reportsDir, 0o700);
  const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
  const writeInside = async (path: string, data: string | Buffer) => {
    // Git rejects `..` in tracked paths, but the paths still come from the MR
    // under review, so never write outside the snapshot.
    const file = resolveInside(snapshotDir, path);
    if (!file) {
      warnings.push(`Skipped ${path}: the path would leave the snapshot directory.`);
      return;
    }
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data);
  };

  for (const { path, data } of whole.contents) await writeInside(path, data);
  await writeInside("mr.json", json(mr));
  await writeInside("files.json", json(whole.files));
  await writeInside("diff.patch", whole.patch);
  await writeInside("commits.json", json(commits));
  for (const [i, commit] of commits.entries()) {
    const snap = commitSnapshots[i];
    if (!snap) continue;
    for (const { path, data } of snap.contents) await writeInside(path, data);
    await writeInside(`commits/${commit.sha}/files.json`, json(snap.files));
    await writeInside(`commits/${commit.sha}/diff.patch`, snap.patch);
  }

  return {
    snapshotDir,
    snapshotId,
    project,
    iid: target.iid,
    title: mr.title,
    url: mr.url,
    ticketKey: findTicketKey(mr.title, mr.sourceBranch, description),
    figmaLinks: findFigmaLinks(description),
    headSha,
    fileCount: whole.files.length,
    commits: commits.map((c, i) => ({
      sha: c.sha,
      title: c.title,
      fromTarget: c.fromTarget,
      fileCount: commitSnapshots[i]?.files.length ?? 0,
    })),
    warnings,
  };
}

/**
 * Compares a merge with the automatic merge of its two parents (computed by
 * `gitMerge` into a throwaway object store). The merge is hidden as "from the
 * target" only when its other parent is already in the MR's base and its
 * result is exactly the automatic one: no conflict resolution, no dropped or
 * reverted change, nothing added. Any other merge stays visible; `autoTree`
 * lets its view show just what it changed itself. Octopus merges and git
 * errors fall back to a visible merge diffed against its first parent.
 */
async function compareWithAutoMerge(
  gitMerge: Git,
  git: Git,
  sha: string,
  parents: string[],
  baseSha: string,
): Promise<{ autoTree: string | null; fromTarget: boolean }> {
  const [first, other] = parents;
  if (parents.length !== 2 || !first || !other)
    return { autoTree: null, fromTarget: false };
  // Exit 1 means conflicts: the tree is still written, with conflict markers.
  const auto = await gitMerge([
    "merge-tree",
    "--write-tree",
    "--no-messages",
    first,
    other,
  ]);
  const autoTree = auto.stdout.split("\n")[0]?.trim() ?? "";
  if ((auto.code !== 0 && auto.code !== 1) || !/^[0-9a-f]{40,64}$/.test(autoTree)) {
    return { autoTree: null, fromTarget: false };
  }
  const own = await gitMerge([
    "diff",
    "--no-ext-diff",
    "--no-renames",
    "--quiet",
    autoTree,
    sha,
  ]);
  const clean = auto.code === 0;
  const unchanged = own.code === 0;
  // Identical to a conflicted automatic merge: the conflict markers were
  // committed unresolved. Show it against its first parent so they are seen.
  if (!clean && unchanged) return { autoTree: null, fromTarget: false };
  const otherInBase =
    (await git(["merge-base", "--is-ancestor", other, baseSha])).code === 0;
  return { autoTree, fromTarget: clean && unchanged && otherInBase };
}

/** The empty tree: what a root commit is diffed against. */
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

type Git = (args: string[], input?: string) => ReturnType<Runner>;

type CommitInfo = Omit<CommitView, "files" | "groups" | "blocks">;

type Snapshot = {
  files: FileEntry[];
  /** Paths relative to the snapshot directory. */
  contents: { path: string; data: Buffer }[];
  patch: string;
};

/**
 * The changed files between two commits, with their hunks and the full old and
 * new contents, stored under `<prefix>files/old|new/…`. Read-only.
 */
async function snapshotRange(
  git: Git,
  show: (rev: string, path: string) => Promise<Buffer>,
  from: string,
  to: string,
  prefix: string,
  warnings: string[],
): Promise<Snapshot> {
  const nameStatus = parseNameStatusZ(
    (await git(["diff", "--no-ext-diff", "--name-status", "-z", "-M", from, to])).stdout,
  );
  const binary = parseNumstatBinaryZ(
    (await git(["diff", "--no-ext-diff", "--numstat", "-z", "-M", from, to])).stdout,
  );
  const generatedAttr = await linguistGenerated(
    git,
    nameStatus.map((f) => f.path),
    to,
  );

  const files: FileEntry[] = [];
  const contents: Snapshot["contents"] = [];
  for (const entry of nameStatus) {
    const oldPath = entry.oldPath ?? entry.path;
    let isBinary = binary.has(entry.path);
    let oldBuf: Buffer | null = null;
    let newBuf: Buffer | null = null;
    if (!isBinary) {
      try {
        if (entry.status !== "added") oldBuf = await show(from, oldPath);
        if (entry.status !== "deleted") newBuf = await show(to, entry.path);
      } catch {
        // e.g. a submodule pointer: there is no blob to show.
        warnings.push(`Could not read ${entry.path}; it is shown as binary.`);
        isBinary = true;
        oldBuf = newBuf = null;
      }
    }

    let changes: FileEntry["changes"] = [];
    if (!isBinary) {
      const pathspec = entry.oldPath ? [entry.oldPath, entry.path] : [entry.path];
      const patch = await git([
        "diff",
        "--no-ext-diff",
        "--no-color",
        "-U0",
        "-M",
        from,
        to,
        "--",
        ...pathspec,
      ]);
      changes = parseHunks(patch.stdout);
    }

    files.push({
      path: entry.path,
      ...(entry.oldPath ? { oldPath: entry.oldPath } : {}),
      status: entry.status,
      kind: classifyFile(entry.path, isBinary, generatedAttr.has(entry.path)),
      oldLineCount: oldBuf ? countLines(oldBuf) : 0,
      newLineCount: newBuf ? countLines(newBuf) : 0,
      changes,
      uncovered: [],
      noNote: false,
    });
    if (oldBuf) contents.push({ path: `${prefix}files/old/${oldPath}`, data: oldBuf });
    if (newBuf) contents.push({ path: `${prefix}files/new/${entry.path}`, data: newBuf });
  }

  const patch = (await git(["diff", "--no-ext-diff", "--no-color", "-M", from, to]))
    .stdout;
  return { files, contents, patch };
}

/** Paths marked `linguist-generated` by the .gitattributes of commit `source`. */
async function linguistGenerated(
  git: Git,
  paths: string[],
  source: string,
): Promise<Set<string>> {
  if (paths.length === 0) return new Set();
  const out = await git(
    ["check-attr", "-z", "--stdin", `--source=${source}`, "linguist-generated"],
    `${paths.join("\0")}\0`,
  );
  const parts = out.stdout.split("\0");
  const generated = new Set<string>();
  for (let i = 0; i + 2 < parts.length; i += 3) {
    const value = parts[i + 2];
    if (value === "set" || value === "true") generated.add(parts[i] ?? "");
  }
  return generated;
}
