import { cn } from "../lib/cn";
import { useState } from "react";

import { type TreeNode, buildFileTree } from "../report/file-tree";
import type { FileEntry } from "../report/schema";
import { STATUS_LETTER } from "./copy";

const STATUS_TONE: Record<FileEntry["status"], string> = {
  added: "text-success",
  modified: "text-warning",
  deleted: "text-danger",
  renamed: "text-accent",
};

const iconProps = {
  "aria-hidden": true,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** Points right when folded, down when open. */
function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      {...iconProps}
      data-icon="chevron"
      className={cn(
        "text-content-subtle size-3 shrink-0 transition-transform",
        open && "rotate-90",
      )}
    >
      <path d="M6 4l4 4-4 4" />
    </svg>
  );
}

function FolderIcon({ open }: { open: boolean }) {
  return (
    <svg
      {...iconProps}
      data-icon={open ? "folder-open" : "folder"}
      className="text-accent size-4 shrink-0"
    >
      {open ? (
        <>
          <path d="M1.75 12.5V4a1 1 0 0 1 1-1h3.1l1.5 1.5h5.4a1 1 0 0 1 1 1v1.25" />
          <path d="M1.75 12.5l1.8-5.05a1 1 0 0 1 .95-.7h9.9a.75.75 0 0 1 .7 1l-1.75 4.75H1.75z" />
        </>
      ) : (
        <path d="M1.75 4a1 1 0 0 1 1-1h3.1l1.5 1.5h5.9a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1V4z" />
      )}
    </svg>
  );
}

function Counts({ added, removed }: { added: number; removed: number }) {
  if (added === 0 && removed === 0) return null;
  return (
    <span className="shrink-0 font-mono text-[11px] tabular-nums">
      {added > 0 && <span className="text-success">+{added}</span>}
      {added > 0 && removed > 0 && " "}
      {removed > 0 && <span className="text-danger">−{removed}</span>}
    </span>
  );
}

function NoteBadge({ file }: { file: FileEntry }) {
  if (file.uncovered.length === 0 && !file.noNote) return null;
  return (
    <span
      title={file.noNote ? "No note mentions this file" : "Changes without a note"}
      className="bg-warning/20 shrink-0 rounded px-1 text-[11px]"
    >
      {file.noNote && file.uncovered.length === 0 ? "!" : file.uncovered.length}
    </span>
  );
}

/**
 * The changed files as a folder tree (like GitLab's MR file tree): folders
 * can be folded and show their totals; files show status, +/− lines and
 * whether something in them still lacks a note.
 */
export function FileTreeView(props: {
  files: FileEntry[];
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
}) {
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (path: string) =>
    setFolded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const render = (nodes: TreeNode[], depth: number) =>
    nodes.map((node) => {
      const indent = { paddingLeft: `${0.5 + depth * 0.875}rem` };
      if (node.type === "dir") {
        const open = !folded.has(node.path);
        return (
          <li key={`dir:${node.path}`}>
            <button
              type="button"
              aria-expanded={open}
              title={`${node.path} · ${node.fileCount} changed`}
              onClick={() => toggle(node.path)}
              style={indent}
              className="rounded-control hover:bg-surface-sunken flex w-full items-center gap-1.5 py-1 pr-2 text-left"
            >
              <ChevronIcon open={open} />
              <FolderIcon open={open} />
              <span className="min-w-0 flex-1 truncate text-xs font-medium">
                {node.name}
              </span>
              <Counts added={node.added} removed={node.removed} />
            </button>
            {open && <ul>{render(node.children, depth + 1)}</ul>}
          </li>
        );
      }
      const { file } = node;
      const selected = props.selectedPath === file.path;
      return (
        <li key={`file:${file.path}`}>
          <button
            type="button"
            aria-current={selected ? "true" : undefined}
            title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
            onClick={() => props.onSelectFile(file.path)}
            style={indent}
            className={cn(
              "rounded-control flex w-full items-baseline gap-1.5 py-1 pr-2 text-left",
              "hover:bg-surface-sunken",
              selected && "bg-accent-subtle text-accent",
            )}
          >
            <span
              className={cn(
                "w-3 font-mono text-[11px] font-semibold",
                STATUS_TONE[file.status],
              )}
            >
              {STATUS_LETTER[file.status]}
            </span>
            <span
              className={cn(
                "min-w-0 flex-1 truncate font-mono text-xs",
                file.status === "deleted" && "line-through opacity-70",
              )}
            >
              {node.name}
            </span>
            <Counts added={node.added} removed={node.removed} />
            <NoteBadge file={file} />
          </button>
        </li>
      );
    });

  return <ul>{render(buildFileTree(props.files), 0)}</ul>;
}
