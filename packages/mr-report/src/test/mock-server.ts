import { vi } from "vitest";

import type { Report, ReportListItem } from "../report/schema";
import { fixtureContent, fixtureReport } from "./fixture";

/**
 * Stubs `fetch` with a tiny in-memory report server: the report list, one
 * report, and the fixture's file contents.
 */
export function mockReportServer(
  opts: { report?: unknown; list?: ReportListItem[] } = {},
) {
  const report = (opts.report ?? fixtureReport) as Report;
  const list: ReportListItem[] = opts.list ?? [
    {
      project: report.mr.project,
      iid: report.mr.iid,
      title: report.mr.title,
      snapshots: [
        {
          id: report.snapshotId,
          generatedAt: report.generatedAt,
          headSha: report.mr.headSha,
        },
      ],
    },
  ];
  const fetchMock = vi.fn((url: string) => {
    const respond = (status: number, body: string) =>
      Promise.resolve(new Response(body, { status }));
    if (url === "/api/reports") return respond(200, JSON.stringify(list));
    if (url.endsWith("/report.json")) return respond(200, JSON.stringify(report));
    const file = /\/files\/(old|new)\/(.+)$/.exec(url);
    if (file) {
      const path = (file[2] ?? "").split("/").map(decodeURIComponent).join("/");
      const content = fixtureContent(file[1] as "old" | "new", path);
      return content === null ? respond(404, "Not found") : respond(200, content);
    }
    return respond(404, "Not found");
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
