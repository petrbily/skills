import { cn } from "../lib/cn";

import type { CommitView } from "../report/schema";

/**
 * "All changes" plus every commit, in order. The selected entry drives the
 * whole view; commits already opened carry a check mark.
 */
export function CommitPicker(props: {
  commits: CommitView[];
  /** null = All changes */
  selected: string | null;
  visited: ReadonlySet<string>;
  onSelect: (sha: string | null) => void;
  hiddenMerges: number;
  showMerges: boolean;
  onToggleMerges: () => void;
  /** The MR's target branch, e.g. "main". */
  target: string;
}) {
  const order: (string | null)[] = [null, ...props.commits.map((c) => c.sha)];
  const index = order.indexOf(props.selected);
  const authored = props.commits.filter((c) => !c.fromTarget);
  const opened = authored.filter((c) => props.visited.has(c.sha)).length;

  const chip = (sha: string | null, label: string, title?: string) => (
    <button
      key={sha ?? "all"}
      type="button"
      title={title}
      aria-pressed={props.selected === sha}
      onClick={() => props.onSelect(sha)}
      className={cn(
        "rounded-control border-border shrink-0 border px-2.5 py-1 text-xs whitespace-nowrap",
        props.selected === sha
          ? "bg-accent-subtle text-accent border-accent font-medium"
          : "hover:bg-surface-sunken",
      )}
    >
      {label}
    </button>
  );

  return (
    <div
      role="toolbar"
      aria-label="Commits"
      className="border-border flex items-center gap-2 border-b px-4 py-2"
    >
      <button
        type="button"
        aria-label="Previous commit"
        title="Previous commit ([)"
        disabled={index <= 0}
        onClick={() => props.onSelect(order[index - 1] ?? null)}
        className="rounded-control hover:bg-surface-sunken px-1.5 py-1 text-xs disabled:opacity-40"
      >
        ◀
      </button>
      <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
        {chip(null, "All changes")}
        {props.commits.map((commit) => {
          const mark = props.visited.has(commit.sha) ? " ✓" : "";
          const title = `${commit.title}\n${commit.author} · ${new Date(commit.authoredAt).toLocaleString()}`;
          // Merges from the target take no number, so authored commits keep theirs.
          const number = commit.fromTarget
            ? "merge"
            : String(authored.findIndex((c) => c.sha === commit.sha) + 1);
          return chip(
            commit.sha,
            `${number} · ${commit.sha.slice(0, 7)} ${truncate(commit.title, 48)}${mark}`,
            title,
          );
        })}
      </div>
      <button
        type="button"
        aria-label="Next commit"
        title="Next commit (])"
        disabled={index >= order.length - 1}
        onClick={() => props.onSelect(order[index + 1] ?? null)}
        className="rounded-control hover:bg-surface-sunken px-1.5 py-1 text-xs disabled:opacity-40"
      >
        ▶
      </button>
      <span className="text-content-subtle shrink-0 text-xs">
        {opened} of {authored.length} commits opened
      </span>
      {(props.hiddenMerges > 0 || props.showMerges) && (
        <button
          type="button"
          onClick={props.onToggleMerges}
          className="text-content-muted hover:text-content shrink-0 text-xs underline-offset-2 hover:underline"
        >
          {props.showMerges
            ? `Hide merges from ${props.target}`
            : `Show merges from ${props.target} (${props.hiddenMerges})`}
        </button>
      )}
    </div>
  );
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
