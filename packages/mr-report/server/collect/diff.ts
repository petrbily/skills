import type { FileChange, FileEntry } from "../../src/report/schema";

export type NameStatus = { status: FileEntry["status"]; path: string; oldPath?: string };

/** Parses `git diff --name-status -z -M`. */
export function parseNameStatusZ(out: string): NameStatus[] {
  const parts = out.split("\0");
  const result: NameStatus[] = [];
  let i = 0;
  while (i < parts.length) {
    const code = parts[i++];
    if (!code) continue;
    const letter = code[0];
    if (letter === "R" || letter === "C") {
      const oldPath = parts[i++] ?? "";
      const path = parts[i++] ?? "";
      result.push(
        letter === "R" ? { status: "renamed", oldPath, path } : { status: "added", path },
      );
      continue;
    }
    const path = parts[i++] ?? "";
    if (letter === "A") result.push({ status: "added", path });
    else if (letter === "D") result.push({ status: "deleted", path });
    else result.push({ status: "modified", path });
  }
  return result;
}

/**
 * Parses `git diff --numstat -z -M` and returns the paths git considers binary
 * (both counts `-`). Renames are keyed by their new path.
 */
export function parseNumstatBinaryZ(out: string): Set<string> {
  const parts = out.split("\0");
  const binary = new Set<string>();
  let i = 0;
  while (i < parts.length) {
    const record = parts[i++];
    if (!record) continue;
    const [added, deleted, path = ""] = record.split("\t");
    let target = path;
    if (path === "") {
      i++; // old path
      target = parts[i++] ?? "";
    }
    if (added === "-" && deleted === "-") binary.add(target);
  }
  return binary;
}

/** Reads the `@@ -a,b +c,d @@` headers of a `-U0` patch. */
export function parseHunks(patch: string): FileChange[] {
  const changes: FileChange[] = [];
  for (const line of patch.split("\n")) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!m) continue;
    const oldCount = m[2] === undefined ? 1 : Number(m[2]);
    const newCount = m[4] === undefined ? 1 : Number(m[4]);
    const change: FileChange = {};
    if (oldCount > 0)
      change.old = { start: Number(m[1]), end: Number(m[1]) + oldCount - 1 };
    if (newCount > 0)
      change.new = { start: Number(m[3]), end: Number(m[3]) + newCount - 1 };
    changes.push(change);
  }
  return changes;
}

/** Number of lines as an editor shows them; a trailing newline adds none. */
export function countLines(buf: Buffer): number {
  if (buf.length === 0) return 0;
  let lines = 1;
  for (const byte of buf) if (byte === 0x0a) lines++;
  return buf[buf.length - 1] === 0x0a ? lines - 1 : lines;
}
