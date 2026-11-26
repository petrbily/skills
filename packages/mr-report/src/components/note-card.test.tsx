import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { fixtureReport } from "../test/fixture";
import { NoteCard } from "./note-card";

const block = (id: string) => {
  const found = fixtureReport.blocks.find((b) => b.id === id);
  if (!found) throw new Error(id);
  return found;
};

function renderCard(id: string, onOpenRef = vi.fn()) {
  render(
    <NoteCard
      block={block(id)}
      active={false}
      onSelect={vi.fn()}
      onOpenRef={onOpenRef}
    />,
  );
  return onOpenRef;
}

describe("NoteCard", () => {
  it("shows what the block does, the AC it serves and a link to its test", () => {
    const onOpenRef = renderCard("b1");
    expect(screen.getByText(/Builds the CSV text/)).toBeInTheDocument();
    expect(screen.getByText("AC2")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "src/export/exportCsv.test.ts:3" }),
    );
    expect(onOpenRef).toHaveBeenCalledWith({
      path: "src/export/exportCsv.test.ts",
      line: 3,
      inMr: true,
    });
  });

  it("warns when no test was found", () => {
    renderCard("b2");
    expect(screen.getByText("No test found")).toHaveAttribute("data-tone", "warning");
  });

  it("labels inferred reasons, shows callers and lists repo tests as plain text", () => {
    renderCard("b3");
    expect(screen.getByText("Inferred from code")).toBeInTheDocument();
    expect(screen.getByText("6 callers, all updated")).toBeInTheDocument();
    expect(screen.getByText("src/expenses/ExpenseRow.test.tsx:12")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "src/expenses/ExpenseRow.test.tsx:12" }),
    ).toBeNull();
  });

  it("flags a change with no stated reason", () => {
    renderCard("b6");
    expect(screen.getByText("No stated reason")).toHaveAttribute("data-tone", "warning");
  });

  it("hides the tests line where tests do not apply", () => {
    renderCard("b4");
    expect(screen.queryByText("No test found")).toBeNull();
    expect(screen.queryByText(/^Tests/)).toBeNull();
  });

  it("shows callers that were not all updated as a warning, and block warnings", () => {
    const b = structuredClone(block("b3"));
    b.callers = { count: 3, allUpdated: false, refs: [] };
    b.warnings = ["Hard-coded token at src/config.ts:4"];
    render(<NoteCard block={b} active={false} onSelect={vi.fn()} onOpenRef={vi.fn()} />);
    expect(screen.getByText("3 callers, not all updated")).toHaveAttribute(
      "data-tone",
      "warning",
    );
    expect(screen.getByText("Hard-coded token at src/config.ts:4")).toBeInTheDocument();
  });
});
