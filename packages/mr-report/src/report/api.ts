import type { Report, ReportListItem } from "./schema";
import { type ValidationIssue, validateReport } from "./validate";

export class ReportLoadError extends Error {
  override name = "ReportLoadError";
  constructor(
    message: string,
    readonly issues: ValidationIssue[] = [],
  ) {
    super(message);
  }
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

function snapshotBase(project: string, iid: number, snapshotId: string): string {
  return `/reports/${encodeURIComponent(project)}/mr-${iid}/${encodeURIComponent(snapshotId)}`;
}

export async function fetchReportList(): Promise<ReportListItem[]> {
  const res = await fetch("/api/reports");
  if (!res.ok) throw new ReportLoadError(`Could not list reports (HTTP ${res.status})`);
  return (await res.json()) as ReportListItem[];
}

/** Loads and validates a snapshot's report.json. */
export async function fetchReport(
  project: string,
  iid: number,
  snapshotId: string,
): Promise<Report> {
  const res = await fetch(`${snapshotBase(project, iid, snapshotId)}/report.json`);
  if (res.status === 404) throw new ReportLoadError("Report not found");
  if (!res.ok)
    throw new ReportLoadError(`Could not load the report (HTTP ${res.status})`);
  const result = validateReport(await res.json());
  if (!result.ok) throw new ReportLoadError("The report is not valid", result.issues);
  return result.report;
}

export function fileContentUrl(
  project: string,
  iid: number,
  snapshotId: string,
  side: "old" | "new",
  path: string,
  commit?: string,
): string {
  const scope = commit ? `/commits/${encodeURIComponent(commit)}` : "";
  return `${snapshotBase(project, iid, snapshotId)}${scope}/files/${side}/${encodePath(path)}`;
}

/** A file's content on one side, or null when that side does not exist. */
export async function fetchFileContent(
  project: string,
  iid: number,
  snapshotId: string,
  side: "old" | "new",
  path: string,
  commit?: string,
): Promise<string | null> {
  const res = await fetch(fileContentUrl(project, iid, snapshotId, side, path, commit));
  if (res.status === 404) return null;
  if (!res.ok) throw new ReportLoadError(`Could not load ${path} (HTTP ${res.status})`);
  return res.text();
}
