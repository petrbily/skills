import { isAbsolute, join, resolve, sep } from "node:path";

/**
 * Joins a relative path under `root` only if it cannot escape it: no absolute
 * paths, no `.`/`..`/empty segments, no backslashes or NUL. Returns null
 * otherwise. Used for every write into a snapshot and every file the server
 * reads, since paths come from the MR under review or from the URL.
 */
export function resolveInside(root: string, rel: string): string | null {
  if (rel === "" || isAbsolute(rel) || rel.includes("\0") || rel.includes("\\"))
    return null;
  if (
    rel
      .split("/")
      .some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    return null;
  }
  const base = resolve(root);
  const full = resolve(join(base, rel));
  return full.startsWith(base + sep) ? full : null;
}

/** Quotes a value for a POSIX shell unless it is a plain ref-like word. */
export function shellQuote(value: string): string {
  if (/^[A-Za-z0-9._/@+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
