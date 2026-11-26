import type { FileEntry } from "../../src/report/schema";

const LOCKFILES = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "composer.lock",
  "Gemfile.lock",
  "poetry.lock",
  "Cargo.lock",
  "go.sum",
  "gradle.lockfile",
]);

const GENERATED = [
  /\.min\.(js|css)$/,
  /\.snap$/,
  /(^|\/)__generated__\//,
  /(^|\/)generated\//,
];

/**
 * Generated files (lockfiles, minified bundles, snapshots, codegen output or
 * anything marked `linguist-generated`) get one file-level note and start
 * collapsed in the viewer.
 */
export function classifyFile(
  path: string,
  isBinary: boolean,
  linguistGenerated: boolean,
): FileEntry["kind"] {
  if (isBinary) return "binary";
  const base = path.split("/").pop() ?? path;
  if (linguistGenerated || LOCKFILES.has(base) || GENERATED.some((re) => re.test(path))) {
    return "generated";
  }
  return "text";
}
