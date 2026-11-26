import { z } from "zod";

import type { Ticket } from "../../src/report/schema";
import { type Runner, runCommand } from "../run";
import { extractAcs } from "./acs";
import { adfToMarkdown } from "./adf";
import { findFigmaLinks } from "./links";

const ACLI_FIELDS = "key,issuetype,summary,description,parent";

/**
 * The Jira REST v3 issue shape `acli jira workitem view --json` is assumed to
 * return. Fields may also sit at the top level. Confirm against real output at
 * the acceptance run.
 */
const fieldsSchema = z.object({
  summary: z.string().nullish(),
  description: z.unknown().optional(),
  issuetype: z.object({ subtask: z.boolean().nullish() }).nullish(),
  parent: z.object({ key: z.string() }).nullish(),
});
const issueSchema = fieldsSchema.extend({
  key: z.string().nullish(),
  self: z.string().nullish(),
  fields: fieldsSchema.nullish(),
});

type Issue = {
  summary: string;
  markdown: string;
  subtask: boolean;
  parentKey?: string;
  url?: string;
};

async function viewIssue(key: string, cwd: string, run: Runner): Promise<Issue | null> {
  const result = await run(
    "acli",
    ["jira", "workitem", "view", key, "--fields", ACLI_FIELDS, "--json"],
    { cwd },
  );
  if (result.code !== 0) return null;
  let raw: z.infer<typeof issueSchema>;
  try {
    raw = issueSchema.parse(JSON.parse(result.stdout));
  } catch {
    return null;
  }
  const fields = raw.fields ?? raw;
  let url: string | undefined;
  if (raw.self) {
    try {
      url = `https://${new URL(raw.self).host}/browse/${key}`;
    } catch {
      url = undefined;
    }
  }
  return {
    summary: fields.summary ?? "",
    markdown: adfToMarkdown(fields.description),
    subtask: fields.issuetype?.subtask === true,
    ...(fields.parent?.key ? { parentKey: fields.parent.key } : {}),
    ...(url ? { url } : {}),
  };
}

/**
 * Why acli could not read a ticket. `workitem view` fails with the same
 * generic message whether the user is logged out or the ticket is missing, so
 * ask `auth status`, which fails when logged out. runCommand reports a
 * missing binary as exit code 127.
 */
async function whyUnreadable(cwd: string, run: Runner): Promise<Ticket["reason"]> {
  const status = await run("acli", ["jira", "auth", "status"], { cwd });
  if (status.code === 127) return "acli-missing";
  return status.code === 0 ? "not-found" : "not-logged-in";
}

/**
 * Reads a Jira ticket with acli and extracts its ACs from the description.
 * A sub-task without its own AC section falls back to its parent story's ACs.
 */
export async function fetchTicket(
  key: string,
  opts: { cwd: string; run?: Runner },
): Promise<{ ticket: Ticket; markdown: string; figmaLinks: string[] }> {
  const run = opts.run ?? runCommand;
  const issue = await viewIssue(key, opts.cwd, run);
  if (!issue) {
    const reason = await whyUnreadable(opts.cwd, run);
    return {
      ticket: { status: "not-readable", key, reason, acSource: "none", acs: [] },
      markdown: "",
      figmaLinks: [],
    };
  }

  let markdown = issue.markdown;
  let acs = extractAcs(issue.markdown);
  let acSource: Ticket["acSource"] = acs.length > 0 ? "ticket" : "none";
  let parentKey: string | undefined;

  if (acs.length === 0 && issue.subtask && issue.parentKey) {
    const parent = await viewIssue(issue.parentKey, opts.cwd, run);
    if (parent) {
      markdown = `${issue.markdown}\n\n---\n\nParent ${issue.parentKey}: ${parent.summary}\n\n${parent.markdown}`;
      const parentAcs = extractAcs(parent.markdown);
      if (parentAcs.length > 0) {
        acs = parentAcs;
        acSource = "parent";
        parentKey = issue.parentKey;
      }
    }
  }

  const ticket: Ticket = {
    status: "read",
    key,
    ...(issue.url ? { url: issue.url } : {}),
    summary: issue.summary,
    descriptionMarkdown: markdown,
    acSource,
    ...(parentKey ? { parentKey } : {}),
    acs,
  };
  return { ticket, markdown, figmaLinks: findFigmaLinks(markdown) };
}
