import { cn } from "../lib/cn";

import { orderedGroups } from "../report/derive";
import type { Block, Report } from "../report/schema";
import { CHANGE_LABEL, GROUP_KIND_LABEL } from "./copy";
import { FileTreeView } from "./file-tree-view";

export type SidebarMode = "groups" | "files";

function ModeToggle(props: { mode: SidebarMode; onChange: (mode: SidebarMode) => void }) {
  const option = (mode: SidebarMode, label: string) => (
    <button
      type="button"
      aria-pressed={props.mode === mode}
      onClick={() => props.onChange(mode)}
      className={cn(
        "rounded-control px-2 py-1 text-xs",
        props.mode === mode
          ? "bg-accent-subtle text-accent font-medium"
          : "text-content-muted hover:bg-surface-sunken",
      )}
    >
      {label}
    </button>
  );
  return (
    <div className="border-border flex gap-1 border-b p-2">
      {option("groups", "By purpose")}
      {option("files", "Files")}
    </div>
  );
}

/** Left column: blocks grouped by purpose, or a flat list of changed files. */
export function Sidebar(props: {
  report: Report;
  mode: SidebarMode;
  onModeChange: (mode: SidebarMode) => void;
  activeBlockId: string | null;
  highlightedBlockIds: ReadonlySet<string>;
  selectedPath: string | null;
  onSelectBlock: (id: string) => void;
  onSelectFile: (path: string) => void;
}) {
  const { report } = props;
  const byId = new Map<string, Block>(report.blocks.map((b) => [b.id, b]));

  return (
    <div className="flex h-full flex-col">
      <ModeToggle mode={props.mode} onChange={props.onModeChange} />
      <nav aria-label="Changes" className="min-h-0 flex-1 overflow-y-auto p-2 text-sm">
        {props.mode === "groups" ? (
          orderedGroups(report).map((group) => (
            <section key={group.id} className="mb-3">
              <h2 className="text-content-subtle mb-1 px-2 text-[11px] tracking-wide uppercase">
                <span className="text-content-muted mr-1 font-semibold">
                  {GROUP_KIND_LABEL[group.kind]}
                </span>
                {group.kind === "ac" || group.kind === "feature" ? group.title : null}
              </h2>
              <ul>
                {group.blockIds.map((id) => {
                  const block = byId.get(id);
                  if (!block) return null;
                  const files = new Set(block.ranges.map((r) => r.path)).size;
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        aria-current={props.activeBlockId === id ? "true" : undefined}
                        data-highlighted={props.highlightedBlockIds.has(id) || undefined}
                        onClick={() => props.onSelectBlock(id)}
                        className={cn(
                          "rounded-control w-full px-2 py-1.5 text-left",
                          "hover:bg-surface-sunken",
                          props.highlightedBlockIds.has(id) && "ring-warning/60 ring-1",
                          props.activeBlockId === id && "bg-accent-subtle text-accent",
                        )}
                      >
                        <span className="block leading-snug">{block.title}</span>
                        <span className="text-content-subtle text-[11px]">
                          {CHANGE_LABEL[block.change]}
                          {files > 1 ? ` · ${files} files` : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        ) : (
          <FileTreeView
            files={report.files}
            selectedPath={props.selectedPath}
            onSelectFile={props.onSelectFile}
          />
        )}
      </nav>
    </div>
  );
}
