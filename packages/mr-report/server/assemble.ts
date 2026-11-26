import { readFile, readdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { type ZodType, z } from "zod";

import {
  type Block,
  type FileEntry,
  REPORT_SCHEMA_VERSION,
  type Report,
  type Ticket,
  type UncoveredSpan,
  analysisSchema,
  blockSchema,
  commitAnalysisSchema,
  commitSchema,
  fileEntrySchema,
  mrSchema,
  ticketSchema,
} from "../src/report/schema";
import { type ValidationIssue, formatPath, validateReport } from "../src/report/validate";

export type UncoveredItem = { path: string } & UncoveredSpan;

/** What still lacks a note in one commit's view. */
export type CommitGaps = {
  sha: string;
  title: string;
  uncovered: UncoveredItem[];
  filesWithoutNote: string[];
};

export type AssembleResult =
  | {
      ok: true;
      report: Report;
      uncovered: UncoveredItem[];
      filesWithoutNote: string[];
      commits: CommitGaps[];
    }
  | { ok: false; issues: ValidationIssue[] };

/** commits.json: what collect knows about each commit. */
const commitInfoSchema = commitSchema.omit({ files: true, groups: true, blocks: true });

/** Line spans and files of a view that no block covers. */
function withCoverage(files: FileEntry[], blocks: Block[]): FileEntry[] {
  return files.map((f) => ({
    ...f,
    uncovered: computeUncovered(f, blocks),
    // Catches what line spans cannot: binaries, pure renames, mode changes,
    // empty files.
    noNote: !blocks.some((b) => b.ranges.some((r) => r.path === f.path)),
  }));
}

function gapsOf(files: FileEntry[]) {
  return {
    uncovered: files.flatMap((f) =>
      f.uncovered.map((span) => ({ path: f.path, ...span })),
    ),
    filesWithoutNote: files.filter((f) => f.noNote).map((f) => f.path),
  };
}

async function readBlockParts(
  dir: string,
  prefix: string,
  read: (name: string) => Promise<Block[] | null>,
): Promise<Block[]> {
  let names: string[];
  try {
    names = (await readdir(join(dir, prefix)))
      .filter((n) => /^blocks\..+\.json$/.test(n))
      .sort();
  } catch {
    return [];
  }
  const blocks: Block[] = [];
  for (const name of names) blocks.push(...((await read(join(prefix, name))) ?? []));
  return blocks;
}

const NO_TICKET: Ticket = { status: "no-key", acSource: "none", acs: [] };

function toSpans(lines: number[], side: UncoveredSpan["side"]): UncoveredSpan[] {
  const spans: UncoveredSpan[] = [];
  for (const line of [...lines].sort((a, b) => a - b)) {
    const last = spans[spans.length - 1];
    if (last && line === last.end + 1) last.end = line;
    else if (!last || line > last.end) spans.push({ side, start: line, end: line });
  }
  return spans;
}

/**
 * The changed lines of a file that no block range covers, per side, merged into
 * spans (old side first). A range with neither side covers the whole file.
 */
export function computeUncovered(file: FileEntry, blocks: Block[]): UncoveredSpan[] {
  if (file.kind === "binary") return [];
  const ranges = blocks.flatMap((b) => b.ranges).filter((r) => r.path === file.path);
  if (ranges.some((r) => !r.old && !r.new)) return [];

  const result: UncoveredSpan[] = [];
  for (const side of ["old", "new"] as const) {
    const covered = ranges.flatMap((r) => (r[side] ? [r[side]] : []));
    const uncovered: number[] = [];
    for (const change of file.changes) {
      const span = change[side];
      if (!span) continue;
      for (let line = span.start; line <= span.end; line++) {
        if (!covered.some((c) => line >= c.start && line <= c.end)) uncovered.push(line);
      }
    }
    result.push(...toSpans(uncovered, side));
  }
  return result;
}

type Read<T> = { ok: true; value: T } | { ok: false };

/**
 * Merges what `collect`, `ticket` and Claude wrote into one report, computes the
 * changes without a note, validates the result, and writes `report.json` only
 * when it is valid.
 */
export async function assembleSnapshot(
  dir: string,
  now: () => Date = () => new Date(),
): Promise<AssembleResult> {
  const issues: ValidationIssue[] = [];

  async function read<T>(
    name: string,
    schema: ZodType<T>,
    optional = false,
  ): Promise<Read<T>> {
    let text: string;
    try {
      text = await readFile(join(dir, name), "utf8");
    } catch {
      if (!optional) issues.push({ path: name, message: "not found" });
      return { ok: false };
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      issues.push({
        path: name,
        message: `is not valid JSON: ${(error as Error).message}`,
      });
      return { ok: false };
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push({
          path: `${name}:${formatPath(issue.path)}`,
          message: issue.message,
        });
      }
      return { ok: false };
    }
    return { ok: true, value: parsed.data };
  }

  const mr = await read("mr.json", mrSchema);
  const files = await read("files.json", z.array(fileEntrySchema));
  const ticket = await read("ticket.json", ticketSchema, true);
  const analysis = await read("analysis.json", analysisSchema);
  const readParts = async (name: string) => {
    const part = await read(name, z.array(blockSchema));
    return part.ok ? part.value : null;
  };
  const parts = await readBlockParts(dir, ".", readParts);
  const commitInfos = await read("commits.json", z.array(commitInfoSchema), true);
  if (issues.length > 0 || !mr.ok || !files.ok || !analysis.ok)
    return { ok: false, issues };

  const blocks = [...analysis.value.blocks, ...parts];
  const infos = commitInfos.ok ? commitInfos.value : [];
  const authored = infos.filter((c) => !c.fromTarget);

  const commits = [];
  for (const info of infos) {
    const at = `commits/${info.sha}`;
    const commitFiles = await read(`${at}/files.json`, z.array(fileEntrySchema));
    let groups: Report["groups"] = [];
    let commitBlocks: Block[] = [];
    // One commit on top of the base: its diff is the MR's, so are its notes.
    const sameAsMr =
      authored.length === 1 &&
      info.sha === mr.value.headSha &&
      info.parents[0] === mr.value.baseSha;
    const own = await read(`${at}/analysis.json`, commitAnalysisSchema, true);
    if (own.ok) {
      groups = own.value.groups;
      commitBlocks = [...own.value.blocks, ...(await readBlockParts(dir, at, readParts))];
    } else if (sameAsMr) {
      groups = analysis.value.groups;
      commitBlocks = blocks;
    } else if (
      !info.fromTarget &&
      (commitFiles.ok ? commitFiles.value.length > 0 : true) &&
      !issues.some((i) => i.path.startsWith(`${at}/analysis.json`))
    ) {
      issues.push({ path: `${at}/analysis.json`, message: "not found" });
    }
    commits.push({
      ...info,
      files: commitFiles.ok
        ? info.fromTarget
          ? commitFiles.value
          : withCoverage(commitFiles.value, commitBlocks)
        : [],
      groups,
      blocks: commitBlocks,
    });
  }
  if (issues.length > 0) return { ok: false, issues };
  const candidate = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    snapshotId: basename(dir),
    generatedAt: now().toISOString(),
    mr: mr.value,
    ticket: ticket.ok ? ticket.value : NO_TICKET,
    figma: analysis.value.figma,
    files: withCoverage(files.value, blocks),
    groups: analysis.value.groups,
    blocks,
    commits,
  };

  const validated = validateReport(candidate);
  if (!validated.ok) return validated;

  await writeFile(
    join(dir, "report.json"),
    `${JSON.stringify(validated.report, null, 2)}\n`,
  );
  return {
    ok: true,
    report: validated.report,
    ...gapsOf(validated.report.files),
    commits: validated.report.commits
      .filter((c) => !c.fromTarget)
      .map((c) => ({ sha: c.sha, title: c.title, ...gapsOf(c.files) })),
  };
}
