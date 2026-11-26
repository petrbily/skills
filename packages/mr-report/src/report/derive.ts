import type {
  Ac,
  Block,
  BlockRange,
  CommitView,
  FileEntry,
  GroupKind,
  Report,
} from "./schema";

export const GROUP_ORDER: readonly GroupKind[] = [
  "ac",
  "feature",
  "carried",
  "tests",
  "unexplained",
];

/** Groups in reading order (stable within a kind). */
export function orderedGroups(report: Report): Report["groups"] {
  return [...report.groups].sort(
    (a, b) => GROUP_ORDER.indexOf(a.kind) - GROUP_ORDER.indexOf(b.kind),
  );
}

/** Every block in reading order: by group, then by the group's own order. */
export function orderedBlocks(report: Report): Block[] {
  const byId = new Map(report.blocks.map((b) => [b.id, b]));
  return orderedGroups(report).flatMap((g) =>
    g.blockIds.flatMap((id) => {
      const block = byId.get(id);
      return block ? [block] : [];
    }),
  );
}

/** Which blocks touch each AC: through the block's own why or its group. */
export function acCoverage(report: Report): { ac: Ac; blockIds: string[] }[] {
  const groupOf = new Map<string, Report["groups"][number]>();
  for (const g of report.groups) for (const id of g.blockIds) groupOf.set(id, g);
  const blocks = orderedBlocks(report);
  return report.ticket.acs.map((ac) => ({
    ac,
    blockIds: blocks
      .filter(
        (b) => b.why.acIds.includes(ac.id) || groupOf.get(b.id)?.acIds.includes(ac.id),
      )
      .map((b) => b.id),
  }));
}

/** Line a range starts on, for ordering and anchoring notes (0 = whole file). */
export const rangeStart = (range: BlockRange): number =>
  range.new?.start ?? range.old?.start ?? 0;

/** The blocks touching a file, each with its earliest range there, top to bottom. */
export function blocksInFile(
  report: Report,
  path: string,
): { block: Block; range: BlockRange }[] {
  return orderedBlocks(report)
    .flatMap((block) => {
      const ranges = block.ranges.filter((r) => r.path === path);
      if (ranges.length === 0) return [];
      const range = ranges.reduce((a, b) => (rangeStart(b) < rangeStart(a) ? b : a));
      return [{ block, range }];
    })
    .sort((a, b) => rangeStart(a.range) - rangeStart(b.range));
}

/** Where a side's content is stored: renamed files keep their old path. */
export function contentPath(file: FileEntry, side: "old" | "new"): string {
  return side === "old" ? (file.oldPath ?? file.path) : file.path;
}

/** Changes without a note: uncovered line spans, plus files no block mentions. */
export function totalUncovered(report: Report): number {
  return report.files.reduce(
    (sum, f) => sum + (f.uncovered.length > 0 ? f.uncovered.length : f.noNote ? 1 : 0),
    0,
  );
}

/** The commits a reviewer steps through; merges from the target are opt-in. */
export function visibleCommits(report: Report, showMerges: boolean): CommitView[] {
  return report.commits.filter((c) => showMerges || !c.fromTarget);
}

/**
 * The report as seen from one commit: that commit's files, groups and blocks
 * in place of the whole-MR ones, so every view component works unchanged.
 */
export function reportForCommit(report: Report, sha: string): Report | null {
  const commit = report.commits.find((c) => c.sha === sha);
  if (!commit) return null;
  return { ...report, files: commit.files, groups: commit.groups, blocks: commit.blocks };
}
