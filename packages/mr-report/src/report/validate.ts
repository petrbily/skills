import { type FileEntry, type LineRange, type Report, reportSchema } from "./schema";

export type ValidationIssue = { path: string; message: string };

export type ValidationResult =
  { ok: true; report: Report } | { ok: false; issues: ValidationIssue[] };

/** `["blocks", 0, "what"]` → `"blocks[0].what"` */
export function formatPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((acc, key) => {
    if (typeof key === "number") return `${acc}[${key}]`;
    return acc ? `${acc}.${String(key)}` : String(key);
  }, "");
}

/**
 * Parses a report and checks the cross-references the schema cannot express:
 * ids, group membership, line ranges against the files, AC ids and test refs.
 * Collects every issue rather than stopping at the first, so the skill can fix
 * them all in one pass.
 */
export function validateReport(input: unknown): ValidationResult {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: formatPath(issue.path),
        message: issue.message,
      })),
    };
  }

  const report = parsed.data;
  const issues: ValidationIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  const commitShas = new Set<string>();
  report.commits.forEach((commit, ci) => {
    if (commitShas.has(commit.sha)) {
      add(`commits[${ci}].sha`, `duplicate commit "${commit.sha}"`);
    }
    commitShas.add(commit.sha);
  });

  checkView(report, report, "", null, commitShas, add);
  report.commits.forEach((commit) => {
    checkView(
      commit,
      report,
      `commits[${commit.sha.slice(0, 7)}].`,
      commit.sha,
      commitShas,
      add,
    );
  });

  return issues.length === 0 ? { ok: true, report } : { ok: false, issues };
}

type View = Pick<Report, "files" | "groups" | "blocks">;

/**
 * The cross-checks for one view: the whole MR, or one commit (`commitScope`).
 * Paths are prefixed (`commits[0].blocks[1]…`) so issues point at the view.
 */
function checkView(
  view: View,
  report: Report,
  prefix: string,
  commitScope: string | null,
  commitShas: Set<string>,
  add: (path: string, message: string) => void,
) {
  const files = new Map<string, FileEntry>(view.files.map((f) => [f.path, f]));
  const acIds = new Set(report.ticket.acs.map((ac) => ac.id));
  const scope = commitScope === null ? "MR" : "commit";

  const blockIds = new Map<string, number>();
  view.blocks.forEach((block, bi) => {
    if (blockIds.has(block.id))
      add(`${prefix}blocks[${bi}].id`, `duplicate block id "${block.id}"`);
    else blockIds.set(block.id, bi);
  });

  const groupIds = new Set<string>();
  const membership = new Map<string, string[]>();
  view.groups.forEach((group, gi) => {
    if (groupIds.has(group.id))
      add(`${prefix}groups[${gi}].id`, `duplicate group id "${group.id}"`);
    groupIds.add(group.id);
    group.acIds.forEach((ac, ai) => {
      if (!acIds.has(ac))
        add(`${prefix}groups[${gi}].acIds[${ai}]`, `unknown AC id "${ac}"`);
    });
    group.blockIds.forEach((id, i) => {
      if (!blockIds.has(id)) {
        add(
          `${prefix}groups[${gi}].blockIds[${i}]`,
          `group "${group.id}" points at missing block "${id}"`,
        );
        return;
      }
      membership.set(id, [...(membership.get(id) ?? []), group.id]);
    });
  });

  view.blocks.forEach((block, bi) => {
    const at = `${prefix}blocks[${bi}]`;
    const groups = membership.get(block.id) ?? [];
    if (groups.length === 0) add(at, `block "${block.id}" is in no group`);
    if (groups.length > 1) {
      add(at, `block "${block.id}" is in more than one group (${groups.join(", ")})`);
    }

    block.ranges.forEach((range, ri) => {
      const rangeAt = `${at}.ranges[${ri}]`;
      const file = files.get(range.path);
      if (!file) {
        add(`${rangeAt}.path`, `${range.path} is not a file in this ${scope}`);
        return;
      }
      if (file.kind === "binary" && (range.old || range.new)) {
        add(rangeAt, `${range.path} is binary, so it can only have a whole-file range`);
        return;
      }
      checkSide(range.old, "old", file, `${rangeAt}.old`, add);
      checkSide(range.new, "new", file, `${rangeAt}.new`, add);
    });

    // A reason may only cite a source that was actually read.
    if (block.why.source === "ticket" && report.ticket.status !== "read") {
      add(`${at}.why.source`, 'why.source is "ticket" but the ticket was not read');
    }
    if (block.why.source === "figma" && report.figma.status !== "read") {
      add(`${at}.why.source`, 'why.source is "figma" but Figma was not read');
    }
    if (block.why.source === "mr" && report.mr.description.trim() === "") {
      add(`${at}.why.source`, 'why.source is "mr" but the MR has no description');
    }
    if (block.why.source === "commit") {
      const cited = block.why.commit;
      if (cited === undefined && commitScope === null) {
        add(`${at}.why.commit`, 'why.source is "commit" but no commit is named');
      } else if (cited !== undefined && !commitShas.has(cited)) {
        add(`${at}.why.commit`, `${cited} is not a commit of this MR`);
      }
    }
    if (block.why.source === "ac" && block.why.acIds.length === 0) {
      add(`${at}.why.acIds`, 'why.source is "ac" but no AC ids are given');
    }
    block.why.acIds.forEach((ac, ai) => {
      if (!acIds.has(ac)) add(`${at}.why.acIds[${ai}]`, `unknown AC id "${ac}"`);
    });

    const { tests } = block;
    if (
      (tests.status === "in-mr" || tests.status === "in-repo") &&
      tests.refs.length === 0
    ) {
      add(`${at}.tests.refs`, `tests.status is "${tests.status}" but no refs are given`);
    }
    tests.refs.forEach((ref, i) => {
      if (ref.inMr && !files.has(ref.path)) {
        add(
          `${at}.tests.refs[${i}]`,
          `${ref.path} is marked inMr but is not a file in this ${scope}`,
        );
      }
    });
    block.callers?.refs.forEach((ref, i) => {
      if (ref.inMr && !files.has(ref.path)) {
        add(
          `${at}.callers.refs[${i}]`,
          `${ref.path} is marked inMr but is not a file in this ${scope}`,
        );
      }
    });
  });
}

function checkSide(
  range: LineRange | undefined,
  side: "old" | "new",
  file: FileEntry,
  path: string,
  add: (path: string, message: string) => void,
) {
  if (!range) return;
  if (side === "old" && file.status === "added") {
    add(path, `${file.path} is added, so it has no old side`);
    return;
  }
  if (side === "new" && file.status === "deleted") {
    add(path, `${file.path} is deleted, so it has no new side`);
    return;
  }
  const lineCount = side === "old" ? file.oldLineCount : file.newLineCount;
  if (range.end > lineCount) {
    add(path, `ends at line ${range.end} but ${file.path} has ${lineCount} lines`);
  }
}
