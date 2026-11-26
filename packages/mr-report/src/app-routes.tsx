import type { RouteObject } from "react-router";

import { IndexRoute } from "./routes/index-route";
import { LatestRedirect } from "./routes/latest-redirect";
import { ReportRoute } from "./routes/report-route";

export const routes: RouteObject[] = [
  { path: "/", Component: IndexRoute },
  { path: "/r/:project/:mr", Component: LatestRedirect },
  { path: "/r/:project/:mr/:snapshot", Component: ReportRoute },
];
