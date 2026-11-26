import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type ServerConfig = {
  port: number;
  host: "127.0.0.1";
  reportsDir: string;
  webRoot: string;
};

export const DEFAULT_PORT = 4380;

/**
 * Port and reports directory come from `MR_REPORT_PORT` / `MR_REPORT_DIR`.
 * The built viewer sits next to the bundled CLI:
 * `runtime/server/cli.mjs` → `runtime/web`.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  let port = DEFAULT_PORT;
  if (env.MR_REPORT_PORT !== undefined && env.MR_REPORT_PORT !== "") {
    port = Number(env.MR_REPORT_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(
        `MR_REPORT_PORT must be a port number, got "${env.MR_REPORT_PORT}"`,
      );
    }
  }
  return {
    port,
    host: "127.0.0.1",
    reportsDir: env.MR_REPORT_DIR || join(homedir(), ".mr-reports"),
    webRoot: join(dirname(fileURLToPath(import.meta.url)), "..", "web"),
  };
}
