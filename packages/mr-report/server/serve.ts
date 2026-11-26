import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { join } from "node:path";

import type { ServerConfig } from "./config";
import { createReportServer } from "./http";

export const TOKEN_FILE = "server.token";

/** The token the running server wrote, or null. */
export function readToken(reportsDir: string): string | null {
  try {
    return readFileSync(join(reportsDir, TOKEN_FILE), "utf8").trim() || null;
  } catch {
    return null;
  }
}

/**
 * Starts the report server with a fresh random token, then stores the token in
 * a file only the current user can read. `open` trusts a server on the port
 * only if it answers a fresh nonce with that token (see identity.ts), so another
 * program squatting on the port cannot pass itself off as this one.
 */
export async function startServer(cfg: ServerConfig): Promise<Server> {
  const token = randomBytes(16).toString("hex");
  const server = createReportServer({
    reportsDir: cfg.reportsDir,
    webRoot: cfg.webRoot,
    token,
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(cfg.port, cfg.host, resolve);
  });
  mkdirSync(cfg.reportsDir, { recursive: true, mode: 0o700 });
  chmodSync(cfg.reportsDir, 0o700);
  const file = join(cfg.reportsDir, TOKEN_FILE);
  writeFileSync(file, token, { mode: 0o600 });
  chmodSync(file, 0o600);
  // A stopped server leaves no token behind for anyone to reuse.
  server.on("close", () => {
    if (readToken(cfg.reportsDir) === token) rmSync(file, { force: true });
  });
  return server;
}
