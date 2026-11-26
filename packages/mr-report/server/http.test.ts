// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { cloneFixture } from "../src/test/fixture";
import { loadConfig } from "./config";
import { HEALTH, createReportServer, listReports } from "./http";

let root: string;
let reportsDir: string;
let server: Server;
let port: number;

const SNAP = "sample-app/mr-42/20261111T120000Z-abc1234";

function put(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function report(
  id: string,
  generatedAt: string,
  headSha: string,
  project = "sample-app",
  iid = 42,
) {
  const r = cloneFixture();
  return JSON.stringify({
    ...r,
    snapshotId: id,
    generatedAt,
    mr: { ...r.mr, project, iid, headSha, title: `${project} !${iid}` },
  });
}

type Response = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
};

function get(
  path: string,
  method = "GET",
  headers: Record<string, string> = {},
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body }),
      );
    });
    req.on("error", reject);
    req.end();
  });
}

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "mr-report-http-"));
  reportsDir = join(root, "reports");
  const webRoot = join(root, "web");
  put(join(root, "secret.txt"), "TOP SECRET");
  put(join(webRoot, "index.html"), "<html>viewer</html>");
  put(join(webRoot, "assets", "app.js"), "console.log('app')");

  put(
    join(reportsDir, SNAP, "report.json"),
    report("20261111T120000Z-abc1234", "2026-11-11T12:00:00.000Z", "abc1234"),
  );
  put(join(reportsDir, SNAP, "files", "new", "x.html"), "<script>alert(1)</script>");
  put(join(reportsDir, SNAP, "files", "new", "a b#1.ts"), "export const a = 1;\n");
  put(
    join(reportsDir, "sample-app/mr-42/20261112T090000Z-def5678/report.json"),
    report("20261112T090000Z-def5678", "2026-11-12T09:00:00.000Z", "def5678"),
  );
  mkdirSync(join(reportsDir, "sample-app/mr-42/20261113T000000Z-bad0000"), {
    recursive: true,
  });
  put(
    join(reportsDir, "other/mr-1/20261110T080000Z-aaa1111/report.json"),
    report("20261110T080000Z-aaa1111", "2026-11-10T08:00:00.000Z", "aaa1111", "other", 1),
  );

  server = createReportServer({ reportsDir, webRoot });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(root, { recursive: true, force: true });
});

describe("report server", () => {
  it("listens on loopback only", () => {
    expect((server.address() as AddressInfo).address).toBe("127.0.0.1");
  });

  it("answers the health check with its identity", async () => {
    const res = await get("/api/health");
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual(HEALTH);
    expect(HEALTH).toEqual({ app: "mr-report", schemaVersion: 1 });
  });

  it("lists reports newest first and skips snapshots without report.json", async () => {
    const res = await get("/api/reports");
    expect(JSON.parse(res.body)).toEqual([
      {
        project: "sample-app",
        iid: 42,
        title: "sample-app !42",
        snapshots: [
          {
            id: "20261112T090000Z-def5678",
            generatedAt: "2026-11-12T09:00:00.000Z",
            headSha: "def5678",
          },
          {
            id: "20261111T120000Z-abc1234",
            generatedAt: "2026-11-11T12:00:00.000Z",
            headSha: "abc1234",
          },
        ],
      },
      {
        project: "other",
        iid: 1,
        title: "other !1",
        snapshots: [
          {
            id: "20261110T080000Z-aaa1111",
            generatedAt: "2026-11-10T08:00:00.000Z",
            headSha: "aaa1111",
          },
        ],
      },
    ]);
    expect(await listReports(join(root, "does-not-exist"))).toEqual([]);
  });

  it.each([
    "/reports/../secret.txt",
    "/reports/%2e%2e/secret.txt",
    "/reports/sample-app/..%2Fsecret.txt",
    "/reports/%2e%2e%2fsecret.txt",
    "/reports/sample-app/mr-42/../../../secret.txt",
    "/../secret.txt",
    "/assets/..%2F..%2Fsecret.txt",
  ])("never serves a file outside its roots: %s", async (path) => {
    const res = await get(path);
    expect([400, 404]).toContain(res.status);
    expect(res.body).not.toContain("TOP SECRET");
  });

  it("only serves files inside a snapshot, never the server's token or log", async () => {
    put(join(reportsDir, "server.token"), "TOKEN-VALUE");
    put(join(reportsDir, "server.log"), "LOG-VALUE");
    for (const path of [
      "/reports/server.token",
      "/reports/server.log",
      "/reports/sample-app/x.json",
    ]) {
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(res.body).not.toContain("VALUE");
    }
  });

  it("serves report files as plain text with nosniff, even HTML", async () => {
    const res = await get(`/reports/${SNAP}/files/new/x.html`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.body).toBe("<script>alert(1)</script>");
  });

  it("serves report.json as JSON", async () => {
    const res = await get(`/reports/${SNAP}/report.json`);
    expect(res.headers["content-type"]).toBe("application/json");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("decodes percent-encoded path segments", async () => {
    const res = await get(`/reports/${SNAP}/files/new/a%20b%231.ts`);
    expect(res.status).toBe(200);
    expect(res.body).toBe("export const a = 1;\n");
  });

  it("answers 404 for a missing report file", async () => {
    expect((await get(`/reports/${SNAP}/files/new/nope.ts`)).status).toBe(404);
  });

  it("falls back to index.html for app routes", async () => {
    for (const path of [
      "/",
      "/r/sample-app/mr-42",
      "/r/sample-app/mr-42/20261111T120000Z-abc1234/",
    ]) {
      const res = await get(path);
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toBe("text/html; charset=utf-8");
      expect(res.body).toBe("<html>viewer</html>");
    }
  });

  it("serves built assets by extension and 404s missing ones", async () => {
    const res = await get("/assets/app.js");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("text/javascript; charset=utf-8");
    expect((await get("/assets/missing.js")).status).toBe(404);
  });

  it.each(["/api/reports", `/reports/${SNAP}/report.json`, "/r/sample-app/mr-42"])(
    "refuses a foreign Host header (DNS rebinding): %s",
    async (path) => {
      const res = await get(path, "GET", { Host: `evil.example:${port}` });
      expect(res.status).toBe(403);
      expect(res.body).not.toContain("sample-app");
      expect(res.body).not.toContain("viewer");
    },
  );

  it("accepts localhost as well as 127.0.0.1 in the Host header", async () => {
    expect((await get("/api/health", "GET", { Host: `localhost:${port}` })).status).toBe(
      200,
    );
    expect((await get("/api/health", "GET", { Host: `127.0.0.1:${port}` })).status).toBe(
      200,
    );
  });

  it("only allows GET and HEAD", async () => {
    expect((await get("/api/health", "POST")).status).toBe(405);
    const head = await get("/api/health", "HEAD");
    expect(head.status).toBe(200);
    expect(head.body).toBe("");
  });
});

describe("loadConfig", () => {
  it("reads the port and reports directory from the environment", () => {
    expect(
      loadConfig({ MR_REPORT_PORT: "4399", MR_REPORT_DIR: "/x/reports" }),
    ).toMatchObject({
      port: 4399,
      host: "127.0.0.1",
      reportsDir: "/x/reports",
    });
  });

  it("defaults to port 4380 and ~/.mr-reports", () => {
    expect(loadConfig({})).toMatchObject({
      port: 4380,
      reportsDir: join(homedir(), ".mr-reports"),
    });
  });

  it("rejects a port that is not a number", () => {
    expect(() => loadConfig({ MR_REPORT_PORT: "abc" })).toThrow("MR_REPORT_PORT");
  });
});
