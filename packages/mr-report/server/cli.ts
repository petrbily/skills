import { realpathSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { assembleSnapshot } from "./assemble";
import { CollectError, collectSnapshot } from "./collect/collect";
import { loadConfig } from "./config";
import { ensureServer, reportUrl } from "./ensure";
import { startServer } from "./serve";
import type { Ticket } from "../src/report/schema";
import { fetchTicket } from "./ticket/fetch";
import { parseTicketArg } from "./ticket/key";

export type Command =
  | { kind: "collect"; target: string; repo: string }
  /** key null: `--none`, the user said the MR has no Jira task. */
  | { kind: "ticket"; snapshotDir: string; key: string | null }
  | { kind: "assemble"; snapshotDir: string }
  | { kind: "open"; snapshotDir: string }
  | { kind: "serve" }
  | { kind: "help"; exitCode: 0 | 2 };

export const USAGE = `mr-report <command>

  collect <MR> [--repo <dir>]   Snapshot an MR from git: any clone or worktree (!123, MR 123, 123 or a URL)
  ticket <snapshotDir> <KEY>    Read the Jira ticket and its ACs into the snapshot (a key or a Jira link)
  ticket <snapshotDir> --none   Record that the MR has no Jira task
  assemble <snapshotDir>        Merge analysis.json, validate, and write report.json
  open <snapshotDir>            Start the report server if needed and print the report URL
  serve                         Run the report server in the foreground
  help                          Show this help

Environment: MR_REPORT_PORT (default 4380), MR_REPORT_DIR (default ~/.mr-reports)
`;

export function parseArgs(argv: string[], cwd: string): Command {
  const [command, ...rest] = argv;
  const usageError = { kind: "help", exitCode: 2 } as const;
  switch (command) {
    case "help":
    case "--help":
    case "-h":
      return { kind: "help", exitCode: 0 };
    case "collect": {
      const [target, flag, repo] = rest;
      if (!target) return usageError;
      if (flag === undefined) return { kind: "collect", target, repo: cwd };
      if (flag !== "--repo" || !repo) return usageError;
      return { kind: "collect", target, repo: resolve(cwd, repo) };
    }
    case "ticket": {
      const [dir, key] = rest;
      if (!dir || !key) return usageError;
      return {
        kind: "ticket",
        snapshotDir: resolve(cwd, dir),
        key: key === "--none" ? null : key,
      };
    }
    case "assemble":
    case "open": {
      const [dir] = rest;
      if (!dir) return usageError;
      return { kind: command, snapshotDir: resolve(cwd, dir) };
    }
    case "serve":
      return { kind: "serve" };
    default:
      return usageError;
  }
}

export type Io = {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cwd: string;
  env: NodeJS.ProcessEnv;
};

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Machine-readable results go to stdout as one JSON object; human-readable
 * errors go to stderr. Exit codes: 0 ok, 1 invalid report, 2 a stop the user
 * must act on.
 */
export async function main(argv: string[], io: Io): Promise<number> {
  const command = parseArgs(argv, io.cwd);
  try {
    switch (command.kind) {
      case "help":
        (command.exitCode === 0 ? io.stdout : io.stderr)(USAGE);
        return command.exitCode;

      case "collect": {
        const cfg = loadConfig(io.env);
        const result = await collectSnapshot({
          repoDir: command.repo,
          target: command.target,
          reportsDir: cfg.reportsDir,
        });
        io.stdout(json(result));
        return 0;
      }

      case "ticket": {
        let ticket: Ticket = { status: "none", acSource: "none", acs: [] };
        let markdown = "";
        let figmaLinks: string[] = [];
        if (command.key !== null) {
          const key = parseTicketArg(command.key);
          if (!key) {
            io.stderr(
              `Not a Jira key or link: "${command.key}". Use a key such as PROJ-123, a Jira link, or --none.\n`,
            );
            return 2;
          }
          ({ ticket, markdown, figmaLinks } = await fetchTicket(key, {
            cwd: command.snapshotDir,
          }));
        }
        await writeFile(join(command.snapshotDir, "ticket.json"), json(ticket));
        await writeFile(join(command.snapshotDir, "ticket.md"), markdown);
        io.stdout(
          json({
            status: ticket.status,
            key: ticket.key,
            reason: ticket.reason,
            acSource: ticket.acSource,
            parentKey: ticket.parentKey,
            acCount: ticket.acs.length,
            figmaLinks,
          }),
        );
        return 0;
      }

      case "assemble": {
        const result = await assembleSnapshot(command.snapshotDir);
        io.stdout(
          json(
            result.ok
              ? {
                  ok: true,
                  uncovered: result.uncovered,
                  filesWithoutNote: result.filesWithoutNote,
                  commits: result.commits,
                }
              : result,
          ),
        );
        return result.ok ? 0 : 1;
      }

      case "open": {
        let report: { snapshotId: string; mr: { project: string; iid: number } };
        try {
          report = JSON.parse(
            await readFile(join(command.snapshotDir, "report.json"), "utf8"),
          ) as typeof report;
        } catch {
          io.stderr(`No report.json in ${command.snapshotDir}. Run assemble first.\n`);
          return 2;
        }
        const cfg = loadConfig(io.env);
        await ensureServer(cfg);
        io.stdout(
          json({
            url: reportUrl(cfg.port, report.mr.project, report.mr.iid),
            snapshotUrl: reportUrl(
              cfg.port,
              report.mr.project,
              report.mr.iid,
              report.snapshotId,
            ),
          }),
        );
        return 0;
      }

      case "serve": {
        const cfg = loadConfig(io.env);
        const server = await startServer(cfg);
        for (const signal of ["SIGINT", "SIGTERM"] as const) {
          process.once(signal, () => server.close(() => process.exit(0)));
        }
        io.stdout(`MR reports at http://${cfg.host}:${cfg.port}/\n`);
        // Keep running until the process is stopped.
        await new Promise(() => undefined);
        return 0;
      }
    }
  } catch (error) {
    io.stderr(`${(error as Error).message}\n`);
    return error instanceof CollectError || isUserStop(error) ? 2 : 1;
  }
}

function isUserStop(error: unknown): boolean {
  const message = (error as Error).message ?? "";
  return (
    message.startsWith("Port ") ||
    message.startsWith("The report server did not start") ||
    message.startsWith("MR_REPORT_PORT") ||
    (error as NodeJS.ErrnoException).code === "EADDRINUSE"
  );
}

/**
 * Whether this module is the script node was started with. Node resolves
 * symlinks for the main module, so `moduleUrl` is the real path while `argv1`
 * is the path as typed; they differ when the skill folder is a link
 * (`~/.claude/skills/mr-report` → `~/.agents/skills/mr-report`). Compare real
 * paths.
 */
export function invokedDirectly(moduleUrl: string, argv1: string | undefined): boolean {
  if (argv1 === undefined) return false;
  try {
    return realpathSync(fileURLToPath(moduleUrl)) === realpathSync(argv1);
  } catch {
    return false;
  }
}

if (invokedDirectly(import.meta.url, process.argv[1])) {
  void main(process.argv.slice(2), {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    cwd: process.cwd(),
    env: process.env,
  }).then((code) => {
    // `serve` never resolves; every other command exits with its code.
    process.exitCode = code;
  });
}
