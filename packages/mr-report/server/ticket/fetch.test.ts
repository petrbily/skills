// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { Runner } from "../run";
import { fetchTicket } from "./fetch";

const ACLI_FIELDS = "key,issuetype,summary,description,parent";

const adf = (...paragraphs: string[]) => ({
  type: "doc",
  version: 1,
  content: paragraphs.map((p) => ({
    type: "paragraph",
    content: [{ type: "text", text: p }],
  })),
});

const acSection = {
  type: "doc",
  version: 1,
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Acceptance criteria" }],
    },
    {
      type: "bulletList",
      content: ["Export button", "Filters apply"].map((t) => ({
        type: "listItem",
        content: [{ type: "paragraph", content: [{ type: "text", text: t }] }],
      })),
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Design: https://www.figma.com/design/AbC/Exp" }],
    },
  ],
};

const issues: Record<string, unknown> = {
  "PROJ-1": {
    key: "PROJ-1",
    self: "https://example.atlassian.net/rest/api/3/issue/10001",
    fields: {
      summary: "Export expenses",
      description: acSection,
      issuetype: { name: "Story", subtask: false },
    },
  },
  "PROJ-2": {
    key: "PROJ-2",
    self: "https://example.atlassian.net/rest/api/3/issue/10002",
    fields: {
      summary: "Backend part",
      description: adf("Implement the endpoint."),
      issuetype: { name: "Sub-task", subtask: true },
      parent: { key: "PROJ-100" },
    },
  },
  "PROJ-100": {
    key: "PROJ-100",
    fields: {
      summary: "Export story",
      description: acSection,
      issuetype: { name: "Story", subtask: false },
    },
  },
  "PROJ-4": {
    key: "PROJ-4",
    summary: "Fields at top level",
    description: "## AC\n- Works",
    issuetype: { subtask: false },
  },
};

const calls: string[][] = [];
const run: Runner = (cmd, args) => {
  calls.push([cmd, ...args]);
  const key = args[3] ?? "";
  const issue = issues[key];
  if (cmd !== "acli" || !issue) {
    return Promise.resolve({ code: 1, stdout: "", stderr: "not found" });
  }
  return Promise.resolve({ code: 0, stdout: JSON.stringify(issue), stderr: "" });
};

describe("fetchTicket", () => {
  it("reads a story and its ACs with acli", async () => {
    calls.length = 0;
    const { ticket, markdown, figmaLinks } = await fetchTicket("PROJ-1", {
      cwd: "/",
      run,
    });
    expect(calls[0]).toEqual([
      "acli",
      "jira",
      "workitem",
      "view",
      "PROJ-1",
      "--fields",
      ACLI_FIELDS,
      "--json",
    ]);
    expect(ticket).toEqual({
      status: "read",
      key: "PROJ-1",
      url: "https://example.atlassian.net/browse/PROJ-1",
      summary: "Export expenses",
      descriptionMarkdown: markdown,
      acSource: "ticket",
      acs: [
        { id: "AC1", text: "Export button" },
        { id: "AC2", text: "Filters apply" },
      ],
    });
    expect(markdown).toContain("## Acceptance criteria");
    expect(figmaLinks).toEqual(["https://www.figma.com/design/AbC/Exp"]);
  });

  it("falls back to the parent story's ACs for a sub-task without its own", async () => {
    const { ticket, markdown } = await fetchTicket("PROJ-2", { cwd: "/", run });
    expect(ticket).toMatchObject({
      status: "read",
      key: "PROJ-2",
      summary: "Backend part",
      acSource: "parent",
      parentKey: "PROJ-100",
      acs: [
        { id: "AC1", text: "Export button" },
        { id: "AC2", text: "Filters apply" },
      ],
    });
    expect(markdown).toContain("Implement the endpoint.");
    expect(markdown).toContain("Parent PROJ-100");
  });

  // `acli jira auth status` exits 1 with "unauthorized" when logged out;
  // `workitem view` fails with a generic message either way.
  const failing =
    (viewCode: number, authCode: number): Runner =>
    (_cmd, args) =>
      Promise.resolve(
        args[1] === "auth"
          ? { code: authCode, stdout: "", stderr: "" }
          : { code: viewCode, stdout: "", stderr: "failed to fetch work item details" },
      );
  const unreadable = (reason: string) => ({
    status: "not-readable",
    key: "PROJ-3",
    reason,
    acSource: "none",
    acs: [],
  });

  it("says acli is not installed when it cannot be started", async () => {
    const { ticket } = await fetchTicket("PROJ-3", { cwd: "/", run: failing(127, 127) });
    expect(ticket).toEqual(unreadable("acli-missing"));
  });

  it("says acli is not logged in when its auth status fails", async () => {
    const { ticket } = await fetchTicket("PROJ-3", { cwd: "/", run: failing(1, 1) });
    expect(ticket).toEqual(unreadable("not-logged-in"));
  });

  it("says the ticket was not found when acli is logged in but cannot read it", async () => {
    const { ticket } = await fetchTicket("PROJ-3", { cwd: "/", run: failing(1, 0) });
    expect(ticket).toEqual(unreadable("not-found"));
  });

  it("accepts fields at the top level and plain-text descriptions", async () => {
    const { ticket } = await fetchTicket("PROJ-4", { cwd: "/", run });
    expect(ticket).toMatchObject({
      status: "read",
      summary: "Fields at top level",
      acSource: "ticket",
      acs: [{ id: "AC1", text: "Works" }],
    });
    expect(ticket.url).toBeUndefined();
  });
});
