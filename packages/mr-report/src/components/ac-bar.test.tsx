import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Report } from "../report/schema";
import { cloneFixture, fixtureReport } from "../test/fixture";
import { AcBar } from "./ac-bar";

function renderBar(report: Report) {
  return render(
    <AcBar
      report={report}
      highlightedAcId={null}
      onSelectAc={vi.fn()}
      onSelectUncovered={vi.fn()}
    />,
  );
}

describe("AcBar", () => {
  it("shows one chip per AC with how many blocks touch it", () => {
    renderBar(fixtureReport);
    expect(
      screen.getByRole("button", { name: "AC1 · touched by 1 block" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "AC2 · touched by 2 blocks" }),
    ).toBeInTheDocument();
    const untouched = screen.getByRole("button", { name: "AC3 · nothing touches it" });
    expect(untouched).toHaveAttribute("data-tone", "warning");
    expect(untouched).toHaveAttribute("title", "Dates use the user's locale format");
  });

  it("counts the changes without a note", () => {
    renderBar(fixtureReport);
    expect(
      screen.getByRole("button", { name: "2 changes without a note" }),
    ).toBeInTheDocument();
  });

  it("labels parent ACs and does not warn about the ones this MR leaves alone", () => {
    const report = cloneFixture();
    report.ticket = { ...report.ticket, acSource: "parent", parentKey: "PROJ-100" };
    renderBar(report);
    expect(screen.getByText("ACs from parent PROJ-100")).toBeInTheDocument();
    const chip = screen.getByRole("button", { name: "AC3 · not touched in this MR" });
    expect(chip).toHaveAttribute("data-tone", "neutral");
  });

  it("says when there is no ticket, an unreadable one, or one without ACs", () => {
    const noKey = cloneFixture();
    noKey.ticket = { status: "no-key", acSource: "none", acs: [] };
    const { unmount } = renderBar(noKey);
    expect(screen.getByText("No Jira ticket found")).toBeInTheDocument();
    unmount();

    const unreadable = cloneFixture();
    unreadable.ticket = {
      status: "not-readable",
      key: "PROJ-1",
      acSource: "none",
      acs: [],
    };
    renderBar(unreadable);
    expect(screen.getByText("Ticket PROJ-1 could not be read")).toBeInTheDocument();
  });

  it("says when the ticket has no ACs", () => {
    const report = cloneFixture();
    report.ticket = { ...report.ticket, acs: [], acSource: "none" };
    report.blocks.forEach((b) => (b.why = { source: "none", acIds: [], text: "" }));
    report.groups.forEach((g) => (g.acIds = []));
    renderBar(report);
    expect(screen.getByText("No ACs found in PROJ-123")).toBeInTheDocument();
  });

  it("says when Figma could not be read", () => {
    const report = cloneFixture();
    report.figma = { status: "unavailable", frames: [] };
    renderBar(report);
    expect(screen.getByText("Figma not read")).toBeInTheDocument();
  });
});
