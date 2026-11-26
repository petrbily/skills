import { readFile, readdir, stat } from "node:fs/promises";
import {
  type IncomingMessage,
  type Server,
  type ServerResponse,
  createServer,
} from "node:http";
import { extname, join } from "node:path";

import { REPORT_SCHEMA_VERSION, type ReportListItem } from "../src/report/schema";
import { isNonce, proofFor } from "./identity";
import { resolveInside } from "./paths";

export const HEALTH = { app: "mr-report", schemaVersion: REPORT_SCHEMA_VERSION } as const;

const WEB_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".map": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

function send(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  type: string,
  body: string | Buffer,
) {
  res.writeHead(status, {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

const sendText = (
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  body: string,
) => send(req, res, status, "text/plain; charset=utf-8", body);

/**
 * Percent-decodes each segment of a URL path and refuses anything that could
 * walk the filesystem: empty, `.`, `..`, or a segment that decodes to `/`, `\`
 * or NUL. Returns the joined relative path or null.
 */
function decodeSegments(raw: string): string | null {
  const segments: string[] = [];
  for (const part of raw.split("/")) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(part);
    } catch {
      return null;
    }
    if (decoded === "" || decoded === "." || decoded === "..") return null;
    if (/[/\\\0]/.test(decoded)) return null;
    segments.push(decoded);
  }
  return segments.join("/");
}

async function readIfFile(path: string): Promise<Buffer | null> {
  try {
    if (!(await stat(path)).isFile()) return null;
    return await readFile(path);
  } catch {
    return null;
  }
}

async function dirs(path: string): Promise<string[]> {
  try {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

type ReportHead = { generatedAt: string; headSha: string; title: string };

async function readReportHead(path: string): Promise<ReportHead | null> {
  const buf = await readIfFile(path);
  if (!buf) return null;
  try {
    const json = JSON.parse(buf.toString("utf8")) as {
      generatedAt?: unknown;
      mr?: { headSha?: unknown; title?: unknown };
    };
    if (typeof json.generatedAt !== "string" || typeof json.mr?.headSha !== "string")
      return null;
    return {
      generatedAt: json.generatedAt,
      headSha: json.mr.headSha,
      title: typeof json.mr.title === "string" ? json.mr.title : "",
    };
  } catch {
    return null;
  }
}

/** Every MR with at least one assembled snapshot, newest activity first. */
export async function listReports(reportsDir: string): Promise<ReportListItem[]> {
  const items: ReportListItem[] = [];
  for (const project of await dirs(reportsDir)) {
    for (const mrDir of await dirs(join(reportsDir, project))) {
      const iid = /^mr-(\d+)$/.exec(mrDir);
      if (!iid) continue;
      const snapshots: (ReportListItem["snapshots"][number] & { title: string })[] = [];
      for (const id of await dirs(join(reportsDir, project, mrDir))) {
        const head = await readReportHead(
          join(reportsDir, project, mrDir, id, "report.json"),
        );
        if (head) snapshots.push({ id, ...head });
      }
      if (snapshots.length === 0) continue;
      snapshots.sort((a, b) => b.id.localeCompare(a.id));
      items.push({
        project,
        iid: Number(iid[1]),
        title: snapshots[0]?.title ?? "",
        snapshots: snapshots.map(({ id, generatedAt, headSha }) => ({
          id,
          generatedAt,
          headSha,
        })),
      });
    }
  }
  return items.sort((a, b) =>
    (b.snapshots[0]?.id ?? "").localeCompare(a.snapshots[0]?.id ?? ""),
  );
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  cfg: { reportsDir: string; webRoot: string; token?: string },
) {
  // DNS rebinding guard: a web page that points its own domain at 127.0.0.1
  // would send its domain as Host. Only loopback names on our port pass.
  const port = req.socket.localPort;
  const host = (req.headers.host ?? "").toLowerCase();
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
    return sendText(req, res, 403, "Forbidden host");
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return sendText(req, res, 405, "Method not allowed");
  }
  const path = (req.url ?? "/").split("?")[0] ?? "/";

  if (path === "/api/health") {
    const nonce = new URLSearchParams((req.url ?? "").split("?")[1] ?? "").get("nonce");
    const health =
      cfg.token && isNonce(nonce)
        ? { ...HEALTH, proof: proofFor(cfg.token, nonce) }
        : HEALTH;
    return send(req, res, 200, "application/json", JSON.stringify(health));
  }
  if (path === "/api/reports") {
    return send(
      req,
      res,
      200,
      "application/json",
      JSON.stringify(await listReports(cfg.reportsDir)),
    );
  }

  if (path.startsWith("/reports/")) {
    const rel = decodeSegments(path.slice("/reports/".length));
    if (rel === null) return sendText(req, res, 400, "Bad path");
    // Only files inside a snapshot (<project>/mr-<n>/<snapshot>/…) are public;
    // the server's own token and log live at the top of the same directory.
    const parts = rel.split("/");
    if (parts.length < 4 || !/^mr-\d+$/.test(parts[1] ?? "")) {
      return sendText(req, res, 404, "Not found");
    }
    const file = resolveInside(cfg.reportsDir, rel);
    const body = file ? await readIfFile(file) : null;
    if (!body) return sendText(req, res, 404, "Not found");
    // File contents come from the MR under review: never let a browser render
    // them as HTML on this origin.
    const type =
      extname(rel) === ".json" ? "application/json" : "text/plain; charset=utf-8";
    return send(req, res, 200, type, body);
  }

  // The viewer. Paths without an extension are app routes → index.html; only
  // asset paths ever touch the filesystem.
  const lastSegment = path.split("/").pop() ?? "";
  if (extname(lastSegment) === "") {
    const index = await readIfFile(join(cfg.webRoot, "index.html"));
    if (!index)
      return sendText(req, res, 404, "The viewer is not built. Run the build first.");
    return send(req, res, 200, WEB_TYPES[".html"] ?? "text/html", index);
  }
  const rel = decodeSegments(path.slice(1));
  if (rel === null) return sendText(req, res, 400, "Bad path");
  const file = resolveInside(cfg.webRoot, rel);
  const body = file ? await readIfFile(file) : null;
  if (!body) return sendText(req, res, 404, "Not found");
  return send(req, res, 200, WEB_TYPES[extname(rel)] ?? "application/octet-stream", body);
}

/** Not listening yet: the caller binds it to 127.0.0.1. */
export function createReportServer(cfg: {
  reportsDir: string;
  webRoot: string;
  token?: string;
}): Server {
  return createServer((req, res) => {
    handle(req, res, cfg).catch(() => sendText(req, res, 500, "Internal error"));
  });
}
