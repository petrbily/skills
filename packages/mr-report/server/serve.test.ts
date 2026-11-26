// @vitest-environment node
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { get, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { proofFor } from "./identity";
import { TOKEN_FILE, readToken, startServer } from "./serve";

let dir: string;
let server: Server | undefined;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mr-report-serve-"));
});

afterEach(async () => {
  if (server?.listening) await new Promise((resolve) => server?.close(resolve));
  server = undefined;
  rmSync(dir, { recursive: true, force: true });
});

function health(port: number, query = ""): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    get({ host: "127.0.0.1", port, path: `/api/health${query}` }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve(JSON.parse(body) as Record<string, unknown>));
    }).on("error", reject);
  });
}

const start = (reportsDir: string) =>
  startServer({ port: 0, host: "127.0.0.1", reportsDir, webRoot: dir });

describe("startServer", () => {
  it("writes a private random token and proves it without revealing it", async () => {
    const reportsDir = join(dir, "reports");
    server = await start(reportsDir);
    const token = readToken(reportsDir);
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect(statSync(join(reportsDir, TOKEN_FILE)).mode & 0o777).toBe(0o600);

    const port = (server.address() as AddressInfo).port;
    const nonce = "0123456789abcdef0123456789abcdef";
    const answer = await health(port, `?nonce=${nonce}`);
    expect(answer).toEqual({
      app: "mr-report",
      schemaVersion: 1,
      proof: proofFor(token ?? "", nonce),
    });
    expect(JSON.stringify(await health(port))).not.toContain(token);
    expect(JSON.stringify(answer)).not.toContain(token);
  });

  it("uses a new token on every start", async () => {
    const reportsDir = join(dir, "reports");
    server = await start(reportsDir);
    const first = readToken(reportsDir);
    await new Promise((resolve) => server?.close(resolve));
    server = await start(reportsDir);
    expect(readToken(reportsDir)).not.toBe(first);
  });

  it("removes its token when it stops", async () => {
    const reportsDir = join(dir, "reports");
    server = await start(reportsDir);
    await new Promise((resolve) => server?.close(resolve));
    expect(readToken(reportsDir)).toBeNull();
  });

  it("makes an existing reports directory private", async () => {
    const reportsDir = join(dir, "reports");
    mkdirSync(reportsDir);
    chmodSync(reportsDir, 0o755);
    server = await start(reportsDir);
    expect(statSync(reportsDir).mode & 0o777).toBe(0o700);
  });
});

describe("readToken", () => {
  it("returns null when no server has written one", () => {
    expect(readToken(dir)).toBeNull();
  });
});
