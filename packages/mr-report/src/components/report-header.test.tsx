import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { cloneFixture } from "../test/fixture";
import { ReportHeader } from "./report-header";

const LONG =
  "PROJ-123 Hide the travel voucher menu item for restricted employer accounts and make the export of expense lists respect every active filter";

function renderHeader(contextOpen = false, onToggleContext = vi.fn()) {
  const report = cloneFixture();
  report.mr.title = LONG;
  render(
    <ReportHeader
      report={report}
      contextOpen={contextOpen}
      onToggleContext={onToggleContext}
    />,
  );
  return onToggleContext;
}

describe("ReportHeader layout", () => {
  it("keeps the header on one line: a long title is shortened, its full text on hover", () => {
    renderHeader();
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveClass("truncate");
    expect(title).toHaveAttribute("title", LONG);
    expect(title.closest("[data-header-row]")).not.toHaveClass("flex-wrap");
  });

  it("never lets the controls on the right shrink or wrap", () => {
    renderHeader();
    const context = screen.getByRole("button", { name: "Context" });
    expect(context.closest("[data-header-controls]")).toHaveClass("shrink-0");
  });

  it("draws Context as a pill of the same size and style as the Appearance switch", () => {
    renderHeader();
    const context = screen.getByRole("button", { name: "Context" });
    // The switch: a rounded-full, bordered track with p-1 around h-8 segments.
    expect(context).toHaveClass("rounded-full", "border", "border-border", "p-1");
    const inner = context.firstElementChild;
    expect(inner).toHaveClass("h-8", "rounded-full", "text-sm", "font-medium");
    expect(inner).not.toHaveClass("bg-content");
  });

  it("shows Context as pressed while the context panel is open", () => {
    const onToggle = renderHeader(true);
    const context = screen.getByRole("button", { name: "Context" });
    expect(context).toHaveAttribute("aria-expanded", "true");
    expect(context.firstElementChild).toHaveClass("bg-content", "text-surface");
    fireEvent.click(context);
    expect(onToggle).toHaveBeenCalled();
  });

  it("keeps the ticket key visible and lets only its summary shorten", () => {
    renderHeader();
    const key = screen.getByText("PROJ-123", { selector: "span" });
    expect(key).toHaveClass("shrink-0");
    const summary = screen.getByText(/· Export expense list to CSV/);
    expect(summary).toHaveClass("truncate");
  });
});
