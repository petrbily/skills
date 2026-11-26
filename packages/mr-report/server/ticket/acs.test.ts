// @vitest-environment node
import { describe, expect, it } from "vitest";

import { extractAcs } from "./acs";
import { adfToMarkdown } from "./adf";

describe("extractAcs", () => {
  it("takes the top-level bullets under an English heading and folds sub-items in", () => {
    const md = [
      "Intro text.",
      "",
      "## Acceptance criteria",
      "",
      "- Export button",
      "  - visible to all roles",
      "- Respects filters",
      "  including date range",
      "- Locale dates",
      "",
      "## Notes",
      "- not an AC",
    ].join("\n");
    expect(extractAcs(md)).toEqual([
      { id: "AC1", text: "Export button; visible to all roles" },
      { id: "AC2", text: "Respects filters including date range" },
      { id: "AC3", text: "Locale dates" },
    ]);
  });

  it("finds a Czech bold heading with numbered items", () => {
    const md = "Úvod\n\n**Akceptační kritéria:**\n1. Tlačítko export\n2. Filtry platí\n";
    expect(extractAcs(md)).toEqual([
      { id: "AC1", text: "Tlačítko export" },
      { id: "AC2", text: "Filtry platí" },
    ]);
  });

  it("strips AC-number prefixes but numbers the ACs in order", () => {
    const md = "### ACs\n- AC1: Export button\n- AC2 - Filters\n- AC 3) Dates";
    expect(extractAcs(md).map((ac) => [ac.id, ac.text])).toEqual([
      ["AC1", "Export button"],
      ["AC2", "Filters"],
      ["AC3", "Dates"],
    ]);
  });

  it("uses each line when the section has no list", () => {
    const md = "Acceptance criteria:\nUser can export.\nFilters apply.\n\n# Other\nNope";
    expect(extractAcs(md).map((ac) => ac.text)).toEqual([
      "User can export.",
      "Filters apply.",
    ]);
  });

  it("stops at the first unindented paragraph after the list", () => {
    const md = "## AC\n- One\n- Two\n\nSee the design for details.";
    expect(extractAcs(md).map((ac) => ac.text)).toEqual(["One", "Two"]);
  });

  it("returns nothing when there is no AC heading", () => {
    expect(extractAcs("## Description\n- just a list")).toEqual([]);
    expect(extractAcs("")).toEqual([]);
  });
});

describe("extractAcs from Jira ADF", () => {
  const strong = [{ type: "strong" }];
  const t = (text: string, marks?: unknown[]) => ({
    type: "text",
    text,
    ...(marks ? { marks } : {}),
  });
  const p = (...content: unknown[]) => ({ type: "paragraph", content });
  const list = (...items: string[]) => ({
    type: "bulletList",
    content: items.map((i) => ({ type: "listItem", content: [p(t(i))] })),
  });

  it("keeps items under bold sub-labels inside the AC section, prefixed by the label", () => {
    const doc = {
      type: "doc",
      content: [
        p(t("Acceptance criteria:", strong)),
        p(t("Export", strong)),
        list("a", "b"),
        p(t("Filters", strong)),
        list("c", "d"),
      ],
    };
    expect(extractAcs(adfToMarkdown(doc)).map((ac) => ac.text)).toEqual([
      "Export: a",
      "Export: b",
      "Filters: c",
      "Filters: d",
    ]);
  });

  it("stops at an out-of-scope label instead of turning it into ACs", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [t("Acceptance criteria")] },
        list("a", "b"),
        p(t("Out of scope:", strong)),
        list("PDF export"),
      ],
    };
    expect(extractAcs(adfToMarkdown(doc)).map((ac) => ac.text)).toEqual(["a", "b"]);
  });

  it("treats deeper markdown headings as sub-labels and same-level ones as the end", () => {
    const md = "## Acceptance criteria\n### Export\n- a\n### Filters\n- c\n## Notes\n- x";
    expect(extractAcs(md).map((ac) => ac.text)).toEqual(["Export: a", "Filters: c"]);
  });
});
