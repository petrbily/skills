import type { FileEntry } from "./schema";

export type LineCounts = { added: number; removed: number };

export type TreeNode =
  | {
      type: "dir";
      /** Display name; a collapsed chain reads "a/b/c". */
      name: string;
      /** Full path from the repository root. */
      path: string;
      children: TreeNode[];
      added: number;
      removed: number;
      fileCount: number;
    }
  | { type: "file"; name: string; file: FileEntry; added: number; removed: number };

/** Lines added and removed, from git's hunks. */
export function lineCounts(file: FileEntry): LineCounts {
  let added = 0;
  let removed = 0;
  for (const change of file.changes) {
    if (change.new) added += change.new.end - change.new.start + 1;
    if (change.old) removed += change.old.end - change.old.start + 1;
  }
  return { added, removed };
}

type Draft = { dirs: Map<string, Draft>; files: FileEntry[] };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/**
 * The changed files as a folder tree, like GitLab's MR file tree: folders
 * first, then files, alphabetically; a folder whose only content is one
 * subfolder is merged with it ("src/export"). Folders carry the totals of
 * everything below them.
 */
export function buildFileTree(files: FileEntry[]): TreeNode[] {
  const root: Draft = { dirs: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split("/");
    let node = root;
    for (const part of parts.slice(0, -1)) {
      let next = node.dirs.get(part);
      if (!next) {
        next = { dirs: new Map(), files: [] };
        node.dirs.set(part, next);
      }
      node = next;
    }
    node.files.push(file);
  }
  return toNodes(root, "");
}

function toNodes(draft: Draft, prefix: string): TreeNode[] {
  const dirs = [...draft.dirs].map(([name, child]) => {
    let label = name;
    let path = prefix ? `${prefix}/${name}` : name;
    let node = child;
    // Merge single-subfolder chains into one row.
    while (node.files.length === 0 && node.dirs.size === 1) {
      const [[nextName, next]] = [...node.dirs] as [[string, Draft]];
      label = `${label}/${nextName}`;
      path = `${path}/${nextName}`;
      node = next;
    }
    const children = toNodes(node, path);
    const totals = children.reduce(
      (sum, c) => ({
        added: sum.added + c.added,
        removed: sum.removed + c.removed,
        fileCount: sum.fileCount + (c.type === "dir" ? c.fileCount : 1),
      }),
      { added: 0, removed: 0, fileCount: 0 },
    );
    return { type: "dir" as const, name: label, path, children, ...totals };
  });
  const files = draft.files.map((file) => ({
    type: "file" as const,
    name: file.path.split("/").pop() ?? file.path,
    file,
    ...lineCounts(file),
  }));
  return [...dirs.sort(byName), ...files.sort(byName)];
}
