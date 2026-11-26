import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { fixtureReport } from "../test/fixture";
import { Sidebar } from "./sidebar";

function renderTree(onSelectFile = vi.fn()) {
  render(
    <Sidebar
      report={fixtureReport}
      mode="files"
      onModeChange={vi.fn()}
      activeBlockId={null}
      highlightedBlockIds={new Set()}
      selectedPath="src/expenses/ExpenseList.tsx"
      onSelectBlock={vi.fn()}
      onSelectFile={onSelectFile}
    />,
  );
  return { nav: screen.getByRole("navigation", { name: "Changes" }), onSelectFile };
}

const row = (nav: HTMLElement, name: RegExp) => within(nav).getByRole("button", { name });

describe("Sidebar file tree", () => {
  it("shows folders with their totals and files with status and line counts", () => {
    const { nav } = renderTree();
    const src = row(nav, /^src/);
    expect(src).toHaveAttribute("aria-expanded", "true");
    expect(src).toHaveTextContent("+27");
    expect(src).toHaveTextContent("−6");
    const list = row(nav, /ExpenseList\.tsx/);
    expect(list).toHaveTextContent("M");
    expect(list).toHaveTextContent("+6");
    expect(list).toHaveTextContent("−1");
    expect(list).toHaveAttribute("aria-current", "true");
  });

  it("folds and unfolds a folder", () => {
    const { nav } = renderTree();
    fireEvent.click(row(nav, /^expenses/));
    expect(within(nav).queryByRole("button", { name: /ExpenseList\.tsx/ })).toBeNull();
    fireEvent.click(row(nav, /^expenses/));
    expect(row(nav, /ExpenseList\.tsx/)).toBeInTheDocument();
  });

  it("opens a file with its full path", () => {
    const { nav, onSelectFile } = renderTree();
    fireEvent.click(row(nav, /format\.ts/));
    expect(onSelectFile).toHaveBeenCalledWith("src/utils/format.ts");
  });

  it("shows where a renamed file came from, and which files lack a note", () => {
    const { nav } = renderTree();
    expect(row(nav, /renamed file\.ts/)).toHaveAttribute(
      "title",
      "src/expenses/old name#1.ts → src/expenses/renamed file.ts",
    );
    expect(row(nav, /screenshot\.png/)).toHaveTextContent("!");
  });

  it("draws a folder icon that opens and closes with the folder", () => {
    const { nav } = renderTree();
    const expenses = row(nav, /^expenses/);
    const icon = () =>
      expenses.querySelector("svg[data-icon^='folder']")?.getAttribute("data-icon");
    expect(expenses.querySelector("svg[data-icon='chevron']")).not.toBeNull();
    expect(icon()).toBe("folder-open");
    fireEvent.click(expenses);
    expect(icon()).toBe("folder");
  });
});
