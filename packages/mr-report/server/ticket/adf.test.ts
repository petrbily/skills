// @vitest-environment node
import { describe, expect, it } from "vitest";

import { adfToMarkdown } from "./adf";

const text = (t: string, marks?: unknown[]) => ({
  type: "text",
  text: t,
  ...(marks ? { marks } : {}),
});
const para = (...content: unknown[]) => ({ type: "paragraph", content });
const item = (...content: unknown[]) => ({ type: "listItem", content });

const doc = {
  type: "doc",
  version: 1,
  content: [
    para(
      text("Users want "),
      text("spreadsheets", [{ type: "link", attrs: { href: "https://example.com/x" } }]),
      text("."),
    ),
    { type: "heading", attrs: { level: 2 }, content: [text("Acceptance criteria")] },
    {
      type: "bulletList",
      content: [
        item(para(text("Export button")), {
          type: "bulletList",
          content: [item(para(text("visible to all roles")))],
        }),
        item(
          para(
            text("Respects filters"),
            { type: "hardBreak" },
            text("including date range"),
          ),
        ),
      ],
    },
    {
      type: "orderedList",
      content: [
        item(para(text("First"))),
        item(para({ type: "mention", attrs: { text: "@Dev" } })),
      ],
    },
    { type: "codeBlock", attrs: { language: "ts" }, content: [text("const a = 1;")] },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableHeader", content: [para(text("A"))] },
            { type: "tableCell", content: [para(text("B"))] },
          ],
        },
      ],
    },
    {
      type: "panel",
      content: [
        para(
          { type: "inlineCard", attrs: { url: "https://www.figma.com/design/X/Y" } },
          { type: "emoji", attrs: { shortName: ":smile:", text: "😄" } },
        ),
      ],
    },
  ],
};

describe("adfToMarkdown", () => {
  it("renders every handled node type", () => {
    expect(adfToMarkdown(doc)).toBe(
      [
        "Users want spreadsheets (https://example.com/x).",
        "",
        "## Acceptance criteria",
        "",
        "- Export button",
        "  - visible to all roles",
        "- Respects filters",
        "  including date range",
        "",
        "1. First",
        "2. @Dev",
        "",
        "```ts",
        "const a = 1;",
        "```",
        "",
        "A | B",
        "",
        "https://www.figma.com/design/X/Y😄",
      ].join("\n"),
    );
  });

  it("passes plain strings through unchanged", () => {
    expect(adfToMarkdown("already *markdown*")).toBe("already *markdown*");
  });

  it("returns an empty string for nothing", () => {
    expect(adfToMarkdown(null)).toBe("");
    expect(adfToMarkdown(undefined)).toBe("");
  });
});

describe("adfToMarkdown bold labels", () => {
  const strong = [{ type: "strong" }];
  it("keeps a fully bold paragraph recognisable as a label, and drops inline bold", () => {
    const labelled = {
      type: "doc",
      content: [
        para(text("Export", strong)),
        para(text("Users "), text("must", strong), text(" export.")),
      ],
    };
    expect(adfToMarkdown(labelled)).toBe("**Export**\n\nUsers must export.");
  });
});
