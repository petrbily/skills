import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Report } from "../report/schema";

/** The synthetic sample snapshot shared by server and viewer tests. */
// Not `new URL(rel, import.meta.url)`: Vite rewrites that pattern into an asset URL.
export const fixtureDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../fixtures/reports/sample-app/mr-42/20261111T120000Z-abc1234",
);

export const fixtureReport = JSON.parse(
  readFileSync(join(fixtureDir, "report.json"), "utf8"),
) as Report;

/** A deep copy that a test may mutate freely. */
export function cloneFixture(): Report {
  return structuredClone(fixtureReport);
}

export function fixtureContent(side: "old" | "new", path: string): string | null {
  const file = join(fixtureDir, "files", side, path);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}
