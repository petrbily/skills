import { useEffect, useState } from "react";
import { Link } from "react-router";

import { plural } from "../components/copy";
import { fetchReportList } from "../report/api";
import { AppearanceSwitch } from "../theme";
import type { ReportListItem } from "../report/schema";

/** Every MR with a report, grouped by project. */
export function IndexRoute() {
  const [items, setItems] = useState<ReportListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchReportList()
      .then(setItems)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const byProject = new Map<string, ReportListItem[]>();
  for (const item of items ?? []) {
    byProject.set(item.project, [...(byProject.get(item.project) ?? []), item]);
  }

  return (
    <div className="bg-surface text-content min-h-screen">
      <main className="mx-auto max-w-3xl space-y-6 p-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-lg font-semibold">MR reports</h1>
          <AppearanceSwitch />
        </div>
        {error && <p className="text-sm">{error}</p>}
        {items === null && !error && (
          <p className="text-content-muted text-sm">Loading…</p>
        )}
        {items?.length === 0 && (
          <p className="text-content-muted text-sm">
            No reports yet. Run /mr-report inside a project repository.
          </p>
        )}
        {[...byProject].map(([project, mrs]) => (
          <section key={project}>
            <h2 className="text-content-muted mb-2 text-sm font-semibold">{project}</h2>
            <ul className="divide-border border-border rounded-card divide-y border">
              {mrs.map((mr) => (
                <li key={mr.iid} className="flex items-baseline gap-3 px-3 py-2 text-sm">
                  <Link
                    to={`/r/${encodeURIComponent(project)}/mr-${mr.iid}`}
                    className="text-accent min-w-0 flex-1 underline-offset-2 hover:underline"
                  >
                    !{mr.iid} {mr.title}
                  </Link>
                  <span className="text-content-subtle text-xs">
                    {plural(mr.snapshots.length, "snapshot")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
}
