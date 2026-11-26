/**
 * The MR report format: the contract between the `mr-report` skill (which
 * writes it) and the viewer (which reads it). Both halves import these schemas,
 * so a report the CLI accepts is a report the viewer can render.
 *
 * Line numbers are 1-based and inclusive. `old` refers to the MR's base
 * version of a file, `new` to its head version.
 */
import { z } from "zod";

export const REPORT_SCHEMA_VERSION = 1;

const nonEmpty = z.string().min(1);

export const lineRangeSchema = z
  .object({ start: z.number().int().min(1), end: z.number().int().min(1) })
  .refine((r) => r.end >= r.start, { message: "end is before start" });

/** A range with neither side covers the whole file. */
export const blockRangeSchema = z.object({
  path: nonEmpty,
  old: lineRangeSchema.optional(),
  new: lineRangeSchema.optional(),
});

export const codeRefSchema = z.object({
  path: nonEmpty,
  line: z.number().int().min(1),
  inMr: z.boolean(),
});

export const whySchema = z.object({
  source: z.enum(["ac", "mr", "ticket", "figma", "commit", "inferred", "none"]),
  acIds: z.array(nonEmpty).default([]),
  text: z.string(),
  /** For `commit` in the whole-MR notes: which commit's message is cited. */
  commit: nonEmpty.optional(),
});

export const testsSchema = z.object({
  status: z.enum(["in-mr", "in-repo", "none", "not-applicable"]),
  refs: z.array(codeRefSchema).default([]),
});

export const callersSchema = z.object({
  count: z.number().int().min(0),
  allUpdated: z.boolean(),
  refs: z.array(codeRefSchema).default([]),
});

export const blockSchema = z.object({
  id: nonEmpty,
  title: nonEmpty,
  change: z.enum(["added", "changed", "removed", "moved"]),
  ranges: z.array(blockRangeSchema).min(1),
  what: nonEmpty,
  why: whySchema,
  tests: testsSchema,
  callers: callersSchema.optional(),
  warnings: z.array(z.string()).default([]),
});

export const groupKindSchema = z.enum([
  "ac",
  "feature",
  "carried",
  "tests",
  "unexplained",
]);

export const groupSchema = z.object({
  id: nonEmpty,
  kind: groupKindSchema,
  title: nonEmpty,
  acIds: z.array(nonEmpty).default([]),
  blockIds: z.array(nonEmpty).min(1),
});

export const fileChangeSchema = z.object({
  old: lineRangeSchema.optional(),
  new: lineRangeSchema.optional(),
});

export const uncoveredSpanSchema = z.object({
  side: z.enum(["old", "new"]),
  start: z.number().int().min(1),
  end: z.number().int().min(1),
});

export const fileEntrySchema = z.object({
  path: nonEmpty,
  oldPath: nonEmpty.optional(),
  status: z.enum(["added", "modified", "deleted", "renamed"]),
  kind: z.enum(["text", "binary", "generated"]),
  oldLineCount: z.number().int().min(0),
  newLineCount: z.number().int().min(0),
  changes: z.array(fileChangeSchema),
  uncovered: z.array(uncoveredSpanSchema).default([]),
  /** No block mentions this file at all (set by assemble). */
  noNote: z.boolean().default(false),
});

export const acSchema = z.object({ id: nonEmpty, text: nonEmpty });

export const ticketSchema = z.object({
  /**
   * `no-key`: no key in the MR and nobody asked; `none`: the user said the MR
   * has no Jira task.
   */
  status: z.enum(["read", "not-readable", "no-key", "none"]),
  key: nonEmpty.optional(),
  /** Why a `not-readable` ticket could not be read, when known. */
  reason: z.enum(["acli-missing", "not-logged-in", "not-found"]).optional(),
  url: nonEmpty.optional(),
  summary: z.string().optional(),
  descriptionMarkdown: z.string().optional(),
  acSource: z.enum(["ticket", "parent", "none"]),
  parentKey: nonEmpty.optional(),
  acs: z.array(acSchema).default([]),
});

export const figmaSchema = z.object({
  status: z.enum(["read", "not-linked", "unavailable"]),
  frames: z.array(z.object({ url: nonEmpty, title: z.string() })).default([]),
});

export const mrSchema = z.object({
  project: nonEmpty,
  iid: z.number().int().min(1),
  title: z.string(),
  url: z.string(),
  author: z.string(),
  sourceBranch: z.string(),
  targetBranch: z.string(),
  baseSha: nonEmpty,
  headSha: nonEmpty,
  description: z.string(),
});

/**
 * One commit of the MR with its own view: its changes against its first parent
 * and the notes written for them.
 */
export const commitSchema = z.object({
  sha: nonEmpty,
  parents: z.array(nonEmpty),
  title: z.string(),
  message: z.string(),
  author: z.string(),
  authoredAt: z.string(),
  isMerge: z.boolean(),
  /** A merge that only brings the target branch in; hidden by default. */
  fromTarget: z.boolean(),
  /**
   * What the commit's view is diffed against: its first parent, or — for a
   * merge — the automatic merge of its parents, so the view shows only what
   * the merge itself changed (conflict resolutions, dropped or added changes).
   */
  diffAgainst: z.enum(["parent", "auto-merge"]).default("parent"),
  files: z.array(fileEntrySchema).default([]),
  groups: z.array(groupSchema).default([]),
  blocks: z.array(blockSchema).default([]),
});

export const reportSchema = z.object({
  schemaVersion: z.literal(REPORT_SCHEMA_VERSION),
  snapshotId: nonEmpty,
  generatedAt: nonEmpty,
  mr: mrSchema,
  ticket: ticketSchema,
  figma: figmaSchema,
  files: z.array(fileEntrySchema),
  groups: z.array(groupSchema),
  blocks: z.array(blockSchema),
  /** Oldest first. Empty for reports made before per-commit views. */
  commits: z.array(commitSchema).default([]),
});

/** What Claude writes: everything the deterministic steps cannot know. */
export const analysisSchema = z.object({
  figma: figmaSchema,
  groups: z.array(groupSchema),
  blocks: z.array(blockSchema),
});

/** What Claude writes for one commit: `commits/<sha>/analysis.json`. */
export const commitAnalysisSchema = z.object({
  groups: z.array(groupSchema),
  blocks: z.array(blockSchema),
});

export type LineRange = z.infer<typeof lineRangeSchema>;
export type BlockRange = z.infer<typeof blockRangeSchema>;
export type CodeRef = z.infer<typeof codeRefSchema>;
export type Why = z.infer<typeof whySchema>;
export type Tests = z.infer<typeof testsSchema>;
export type Callers = z.infer<typeof callersSchema>;
export type Block = z.infer<typeof blockSchema>;
export type GroupKind = z.infer<typeof groupKindSchema>;
export type Group = z.infer<typeof groupSchema>;
export type FileChange = z.infer<typeof fileChangeSchema>;
export type UncoveredSpan = z.infer<typeof uncoveredSpanSchema>;
export type FileEntry = z.infer<typeof fileEntrySchema>;
export type Ac = z.infer<typeof acSchema>;
export type Ticket = z.infer<typeof ticketSchema>;
export type Figma = z.infer<typeof figmaSchema>;
export type Mr = z.infer<typeof mrSchema>;
export type Report = z.infer<typeof reportSchema>;
export type Analysis = z.infer<typeof analysisSchema>;
export type CommitView = z.infer<typeof commitSchema>;
export type CommitAnalysis = z.infer<typeof commitAnalysisSchema>;

/** One entry of `GET /api/reports`. */
export type ReportListItem = {
  project: string;
  iid: number;
  title: string;
  /** Newest first. */
  snapshots: { id: string; generatedAt: string; headSha: string }[];
};
