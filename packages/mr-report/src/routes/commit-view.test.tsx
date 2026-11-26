import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { routes } from "../app-routes";
import type { DiffViewProps } from "../diff/diff-view";
import { cloneFixture } from "../test/fixture";
import { mockReportServer } from "../test/mock-server";

vi.mock("../diff/diff-view", () => ({
  DiffView: (props: DiffViewProps) => (
    <div data-testid="diff-view">{props.file.path}</div>
  ),
}));

const SNAP = "/r/sample-app/mr-42/20261111T120000Z-abc1234";
const C1 = "11a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4";
const C2 = "abc1234def5678901234567890abcdef12345678";

function renderAt(path = SNAP) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

const picker = () => screen.getByRole("toolbar", { name: "Commits" });
const sidebar = () => screen.getByRole("navigation", { name: "Changes" });

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    // storage unavailable: nothing to clear
  }
});
afterEach(() => vi.unstubAllGlobals());

describe("commit picker", () => {
  it("lists All changes and the authored commits, hiding the merge from main", async () => {
    mockReportServer();
    renderAt();
    await screen.findByTestId("diff-view");
    const buttons = within(picker())
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(buttons).toContain("All changes");
    expect(buttons.some((t) => t?.includes("Add CSV export of the expense list"))).toBe(
      true,
    );
    expect(buttons.some((t) => t?.includes("Move formatAmount to utils"))).toBe(true);
    expect(buttons.some((t) => t?.includes("Merge branch"))).toBe(false);
    expect(within(picker()).getByRole("button", { name: "All changes" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("switches the whole view to one commit", async () => {
    const fetchMock = mockReportServer();
    const router = renderAt();
    await screen.findByTestId("diff-view");
    fireEvent.click(within(picker()).getByRole("button", { name: /1 · 11a2b3c/ }));

    expect(router.state.location.search).toBe(`?commit=${C1}`);
    await waitFor(() =>
      expect(screen.getByTestId("diff-view")).toHaveTextContent(
        "src/expenses/ExpenseList.tsx",
      ),
    );
    expect(within(sidebar()).queryByRole("button", { name: /formatAmount/ })).toBeNull();
    expect(
      within(sidebar()).getByRole("button", { name: /Header: export button added/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/the export respects the active filters/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "AC3 · not touched in this commit" }),
    ).toHaveAttribute("data-tone", "neutral");
    expect(fetchMock).toHaveBeenCalledWith(
      `/reports/sample-app/mr-42/20261111T120000Z-abc1234/commits/${C1}/files/old/src/expenses/ExpenseList.tsx`,
    );
  });

  it("steps through commits with ] and [ and marks the ones opened", async () => {
    mockReportServer();
    renderAt();
    await screen.findByTestId("diff-view");
    fireEvent.keyDown(window, { key: "]" });
    await waitFor(() =>
      expect(
        within(picker()).getByRole("button", { name: /1 · 11a2b3c/ }),
      ).toHaveAttribute("aria-pressed", "true"),
    );
    fireEvent.keyDown(window, { key: "]" });
    await waitFor(() =>
      expect(
        within(sidebar()).getByRole("button", { name: /formatAmount/ }),
      ).toBeInTheDocument(),
    );
    expect(
      within(picker()).getByRole("button", { name: /1 · 11a2b3c/ }),
    ).toHaveTextContent("✓");
    expect(screen.getByText("2 of 2 commits opened")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "[" });
    fireEvent.keyDown(window, { key: "[" });
    await waitFor(() =>
      expect(
        within(picker()).getByRole("button", { name: "All changes" }),
      ).toHaveAttribute("aria-pressed", "true"),
    );
  });

  it("cites the commit message in that commit's notes", async () => {
    mockReportServer();
    renderAt(`${SNAP}?commit=${C2}`);
    await screen.findByTestId("diff-view");
    expect(screen.getByText("Commit message")).toBeInTheDocument();
    expect(screen.getByText("So the CSV export can reuse it.")).toBeInTheDocument();
  });

  it("shows merges from main on request, without notes", async () => {
    mockReportServer();
    renderAt();
    await screen.findByTestId("diff-view");
    fireEvent.click(
      within(picker()).getByRole("button", { name: "Show merges from main (1)" }),
    );
    const mergeChip = within(picker()).getByRole("button", {
      name: /Merge branch 'main'/,
    });
    expect(mergeChip.textContent?.startsWith("merge · 22b3c4d")).toBe(true);
    // Merges take no number, so the authored commits keep theirs.
    expect(
      within(picker()).getByRole("button", { name: /^2 · abc1234/ }),
    ).toBeInTheDocument();
    fireEvent.click(mergeChip);
    expect(
      await screen.findByText("No notes for this commit: it only brings in main."),
    ).toBeInTheDocument();
  });

  it("has no picker for a single-commit MR", async () => {
    const report = cloneFixture();
    report.commits = [report.commits[2]!];
    mockReportServer({ report });
    renderAt();
    await screen.findByTestId("diff-view");
    expect(screen.queryByRole("toolbar", { name: "Commits" })).toBeNull();
  });

  it("shows the commit message right below the picker", async () => {
    mockReportServer();
    renderAt(`${SNAP}?commit=${C1}`);
    await screen.findByTestId("diff-view");
    const message = screen.getByText(/the export respects the active filters/);
    expect(
      picker().compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("explains that a visible merge shows only its own changes", async () => {
    const report = cloneFixture();
    report.commits[1]!.fromTarget = false;
    mockReportServer({ report });
    renderAt(`${SNAP}?commit=${report.commits[1]!.sha}`);
    expect(
      await screen.findByText(
        "This merge changes nothing beyond an automatic merge of its parents.",
      ),
    ).toBeInTheDocument();
  });

  it("accepts [ and ] typed with Option, as on a Czech Mac keyboard", async () => {
    mockReportServer();
    renderAt();
    await screen.findByTestId("diff-view");
    fireEvent.keyDown(window, { key: "]", altKey: true });
    await waitFor(() =>
      expect(
        within(picker()).getByRole("button", { name: /1 · 11a2b3c/ }),
      ).toHaveAttribute("aria-pressed", "true"),
    );
  });

  it("keeps the file tree open while stepping through commits", async () => {
    mockReportServer();
    renderAt();
    await screen.findByTestId("diff-view");
    fireEvent.click(screen.getByRole("button", { name: "Files" }));
    expect(within(sidebar()).getByRole("button", { name: /^utils/ })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "]" });
    await waitFor(() =>
      expect(
        within(picker()).getByRole("button", { name: /1 · 11a2b3c/ }),
      ).toHaveAttribute("aria-pressed", "true"),
    );
    // Still the tree, now of commit 1: it touches src/export and src/expenses only.
    const folders = within(sidebar())
      .getAllByRole("button")
      .filter((b) => b.hasAttribute("aria-expanded"))
      .map((b) => b.textContent?.replace(/^[▾▸]/, "").split(/[+−]/)[0]?.trim());
    expect(folders).toEqual(["src", "expenses", "export"]);
    expect(within(sidebar()).queryByRole("button", { name: /format\.ts/ })).toBeNull();
  });
});
