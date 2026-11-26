import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { fetchReportList } from "../report/api";

/** `/r/:project/mr-:iid` → the newest snapshot of that MR. */
export function LatestRedirect() {
  const params = useParams();
  const navigate = useNavigate();
  const project = params.project ?? "";
  const iid = Number(/^mr-(\d+)$/.exec(params.mr ?? "")?.[1] ?? Number.NaN);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchReportList()
      .then((items) => {
        if (cancelled) return;
        const newest = items.find((i) => i.project === project && i.iid === iid)
          ?.snapshots[0];
        if (!newest) {
          setMissing(true);
          return;
        }
        void navigate(
          `/r/${encodeURIComponent(project)}/mr-${iid}/${encodeURIComponent(newest.id)}`,
          { replace: true },
        );
      })
      .catch(() => !cancelled && setMissing(true));
    return () => {
      cancelled = true;
    };
  }, [project, iid, navigate]);

  return (
    <p className="text-content-muted p-6 text-sm">
      {missing ? "No report for this MR yet." : "Loading…"}
    </p>
  );
}
