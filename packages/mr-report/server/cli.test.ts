// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { invokedDirectly, main, parseArgs } from "./cli";

describe("invokedDirectly", () => {
  let dir: string;
  let cli: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "mr-report-main-"));
    mkdirSync(join(dir, "agents", "mr-report"), { recursive: true });
    mkdirSync(join(dir, "claude"));
    cli = join(dir, "agents", "mr-report", "cli.mjs");
    writeFileSync(cli, "");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  // Node resolves symlinks for the main module, so import.meta.url is the real
  // path while argv[1] is the path the user typed.
  it("is true when node runs the CLI through a symlinked skill folder", () => {
    symlinkSync(join(dir, "agents", "mr-report"), join(dir, "claude", "mr-report"));
    const typed = join(dir, "claude", "mr-report", "cli.mjs");
    expect(invokedDirectly(pathToFileURL(cli).href, typed)).toBe(true);
  });

  it("is true for the real path and false for another file or no file", () => {
    expect(invokedDirectly(pathToFileURL(cli).href, cli)).toBe(true);
    expect(invokedDirectly(pathToFileURL(cli).href, join(dir, "other.mjs"))).toBe(false);
    expect(invokedDirectly(pathToFileURL(cli).href, undefined)).toBe(false);
  });
});

describe("parseArgs", () => {
  it("parses collect with and without --repo", () => {
    expect(parseArgs(["collect", "!7"], "/work")).toEqual({
      kind: "collect",
      target: "!7",
      repo: "/work",
    });
    expect(parseArgs(["collect", "MR 7", "--repo", "/r"], "/work")).toEqual({
      kind: "collect",
      target: "MR 7",
      repo: "/r",
    });
  });

  it("parses ticket, assemble, open and serve", () => {
    expect(parseArgs(["ticket", "/s", "PROJ-1"], "/w")).toEqual({
      kind: "ticket",
      snapshotDir: "/s",
      key: "PROJ-1",
    });
    expect(parseArgs(["assemble", "/s"], "/w")).toEqual({
      kind: "assemble",
      snapshotDir: "/s",
    });
    expect(parseArgs(["open", "/s"], "/w")).toEqual({ kind: "open", snapshotDir: "/s" });
    expect(parseArgs(["serve"], "/w")).toEqual({ kind: "serve" });
  });

  it("resolves relative snapshot directories against the working directory", () => {
    expect(parseArgs(["assemble", "snap"], "/w")).toEqual({
      kind: "assemble",
      snapshotDir: "/w/snap",
    });
  });

  it("shows help on request, and as an error for missing arguments or unknown commands", () => {
    expect(parseArgs(["help"], "/w")).toEqual({ kind: "help", exitCode: 0 });
    expect(parseArgs(["--help"], "/w")).toEqual({ kind: "help", exitCode: 0 });
    expect(parseArgs([], "/w")).toEqual({ kind: "help", exitCode: 2 });
    expect(parseArgs(["collect"], "/w")).toEqual({ kind: "help", exitCode: 2 });
    expect(parseArgs(["ticket", "/s"], "/w")).toEqual({ kind: "help", exitCode: 2 });
    expect(parseArgs(["ticket", "/s", "--none"], "/w")).toEqual({
      kind: "ticket",
      snapshotDir: "/s",
      key: null,
    });
    expect(parseArgs(["frobnicate"], "/w")).toEqual({ kind: "help", exitCode: 2 });
  });
});

describe("main", () => {
  let dir: string;
  let out: string[];
  let err: string[];
  const io = () => ({
    stdout: (s: string) => out.push(s),
    stderr: (s: string) => err.push(s),
    cwd: dir,
    env: { MR_REPORT_DIR: dir },
  });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "mr-report-cli-"));
    out = [];
    err = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("help lists every command", async () => {
    expect(await main(["help"], io())).toBe(0);
    const text = out.join("");
    for (const command of ["collect", "ticket", "assemble", "open", "serve"]) {
      expect(text).toContain(command);
    }
    // collect reads git objects, so any clone or worktree works, on any branch.
    expect(text).not.toContain("local checkout");
    expect(text).toMatch(/any clone or worktree/);
  });

  it("ticket --none records that the MR has no Jira task", async () => {
    expect(await main(["ticket", dir, "--none"], io())).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "ticket.json"), "utf8"))).toEqual({
      status: "none",
      acSource: "none",
      acs: [],
    });
    expect(readFileSync(join(dir, "ticket.md"), "utf8")).toBe("");
    expect(JSON.parse(out.join(""))).toMatchObject({ status: "none" });
  });

  it("ticket refuses something that is not a Jira key or link", async () => {
    expect(await main(["ticket", dir, "not a key"], io())).toBe(2);
    expect(err.join("")).toContain(
      'Not a Jira key or link: "not a key". Use a key such as PROJ-123, a Jira link, or --none.',
    );
  });

  it("open refuses a snapshot that has not been assembled", async () => {
    expect(await main(["open", dir], io())).toBe(2);
    expect(err.join("")).toContain("Run assemble first.");
  });

  it("assemble prints the issues as JSON and exits 1 when it cannot build a report", async () => {
    expect(await main(["assemble", dir], io())).toBe(1);
    const result = JSON.parse(out.join("")) as { ok: boolean; issues: unknown[] };
    expect(result.ok).toBe(false);
    expect(result.issues).toContainEqual({ path: "analysis.json", message: "not found" });
  });

  it("collect reports a bad target on stderr with exit code 2", async () => {
    expect(await main(["collect", "nope", "--repo", dir], io())).toBe(2);
    expect(err.join("")).toContain('Not an MR reference: "nope"');
  });
});
