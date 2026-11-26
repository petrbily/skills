import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, openSync } from "node:fs";
import { get } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { ServerConfig } from "./config";
import { HEALTH } from "./http";
import { newNonce, proofFor } from "./identity";
import { readToken } from "./serve";

export type ProbeResult = "ours" | "other" | "free";

/** Asks whatever listens on the port who it is. */
export function probe(
  port: number,
  expectedToken: string | null,
  timeoutMs = 1000,
): Promise<ProbeResult> {
  const nonce = newNonce();
  return new Promise((resolve) => {
    const req = get(
      { host: "127.0.0.1", port, path: `/api/health?nonce=${nonce}`, timeout: timeoutMs },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => (body += chunk));
        res.on("end", () => {
          try {
            const json = JSON.parse(body) as { app?: unknown; proof?: unknown };
            const ours =
              json.app === HEALTH.app &&
              expectedToken !== null &&
              json.proof === proofFor(expectedToken, nonce);
            resolve(ours ? "ours" : "other");
          } catch {
            resolve("other");
          }
        });
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve("other");
    });
    req.on("error", (error: NodeJS.ErrnoException) => {
      resolve(error.code === "ECONNREFUSED" ? "free" : "other");
    });
  });
}

function spawnDetached(cfg: ServerConfig) {
  mkdirSync(cfg.reportsDir, { recursive: true, mode: 0o700 });
  chmodSync(cfg.reportsDir, 0o700);
  const log = openSync(join(cfg.reportsDir, "server.log"), "a");
  // When bundled, this module lives in runtime/server/cli.mjs, the CLI itself.
  const cli = fileURLToPath(import.meta.url);
  const child = spawn(process.execPath, [cli, "serve"], {
    detached: true,
    stdio: ["ignore", log, log],
    env: {
      ...process.env,
      MR_REPORT_PORT: String(cfg.port),
      MR_REPORT_DIR: cfg.reportsDir,
    },
  });
  child.unref();
}

/**
 * Makes sure our report server answers on the configured port, starting it in
 * the background if the port is free. Never reuses a port held by something
 * else, so a printed URL always points at this tool.
 */
export async function ensureServer(
  cfg: ServerConfig,
  deps: {
    probe?: (port: number) => Promise<ProbeResult>;
    spawnServer?: () => void;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<void> {
  // The token file changes when a server starts, so read it on every check.
  const check = deps.probe ?? ((port: number) => probe(port, readToken(cfg.reportsDir)));
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  const state = await check(cfg.port);
  if (state === "ours") return;
  if (state === "other") {
    throw new Error(
      `Port ${cfg.port} is used by another program. Set MR_REPORT_PORT to a free port.`,
    );
  }

  (deps.spawnServer ?? (() => spawnDetached(cfg)))();
  for (let attempt = 0; attempt < 25; attempt++) {
    await sleep(200);
    if ((await check(cfg.port)) === "ours") return;
  }
  throw new Error(
    `The report server did not start; see ${join(cfg.reportsDir, "server.log")}`,
  );
}

export function reportUrl(
  port: number,
  project: string,
  iid: number,
  snapshotId?: string,
): string {
  const base = `http://127.0.0.1:${port}/r/${encodeURIComponent(project)}/mr-${iid}`;
  return snapshotId ? `${base}/${encodeURIComponent(snapshotId)}` : base;
}
