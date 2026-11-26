import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DiffViewProps } from "../diff/diff-view";
import { routes } from "../app-routes";
import { cloneFixture } from "../test/fixture";
import { mockReportServer } from "../test/mock-server";

const mocks = vi.hoisted(() => ({ diff: null as DiffViewProps | null }));

vi.mock("../diff/diff-view", () => ({
  DiffView: (props: DiffViewProps) => {
    mocks.diff = props;
    return <div data-testid="diff-view">{props.file.path}</div>;
  },
}));

const URL = "/r/sample-app/mr-42/20261111T120000Z-abc1234";

function renderAt(path = URL) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
}

const sidebarItem = (title: string) =>
  within(screen.getByRole("navigation", { name: "Changes" })).getByRole("button", {
    name: new RegExp(title.replace(/[()]/g, "\\$&")),
  });

afterEach(() => vi.unstubAllGlobals());

describe("ReportRoute", () => {
  it("opens on the first block in reading order", async () => {
    mockReportServer();
    renderAt();
    expect(await screen.findByTestId("diff-view")).toHaveTextContent(
      "src/expenses/ExpenseList.tsx",
    );
    expect(sidebarItem("Header: export button added")).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("jumps to an AC's first block when its chip is clicked", async () => {
    mockReportServer();
    renderAt();
    fireEvent.click(
      await screen.findByRole("button", { name: "AC2 · touched by 2 blocks" }),
    );
    expect(sidebarItem("exportCsv(): new function")).toHaveAttribute(
      "aria-current",
      "true",
    );
    await waitFor(() =>
      expect(screen.getByTestId("diff-view")).toHaveTextContent(
        "src/export/exportCsv.ts",
      ),
    );
    expect(screen.getByText("AC2: Export respects active filters")).toBeInTheDocument();
  });

  it("switches the sidebar to a file list", async () => {
    mockReportServer();
    renderAt();
    fireEvent.click(await screen.findByRole("button", { name: "Files" }));
    const files = screen.getByRole("navigation", { name: "Changes" });
    const lock = within(files).getByRole("button", { name: /package-lock\.json/ });
    expect(lock).toHaveTextContent("M");
  });

  it("opens a test file from a note's test link", async () => {
    mockReportServer();
    renderAt();
    fireEvent.click(
      await screen.findByRole("button", { name: "AC2 · touched by 2 blocks" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "src/export/exportCsv.test.ts:3" }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("diff-view")).toHaveTextContent(
        "src/export/exportCsv.test.ts",
      ),
    );
  });

  it("moves to the next block with j and back with k", async () => {
    mockReportServer();
    renderAt();
    await screen.findByTestId("diff-view");
    fireEvent.keyDown(window, { key: "j" });
    expect(sidebarItem("exportCsv(): new function")).toHaveAttribute(
      "aria-current",
      "true",
    );
    fireEvent.keyDown(window, { key: "k" });
    expect(sidebarItem("Header: export button added")).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("shows the MR description as text, never as HTML", async () => {
    const report = cloneFixture();
    report.mr.description = "Hi <img src=x onerror=alert(1)>";
    mockReportServer({ report });
    const { container } = renderAt();
    fireEvent.click(await screen.findByRole("button", { name: "Context" }));
    expect(screen.getByText("Hi <img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });

  it("explains why an invalid report cannot be shown", async () => {
    const report = cloneFixture();
    report.blocks[0]!.why.acIds = ["AC9"];
    mockReportServer({ report });
    renderAt();
    expect(await screen.findByText("The report is not valid")).toBeInTheDocument();
    expect(screen.getByText(/unknown AC id "AC9"/)).toBeInTheDocument();
  });

  it("keeps a clicked block active through the diff's own reveal scrolls", async () => {
    // Split b1 so exportCsv.ts holds two blocks: b1 (lines 1-4) and b7 (5-6).
    const report = cloneFixture();
    const b1 = report.blocks.find((b) => b.id === "b1")!;
    b1.ranges = [{ path: "src/export/exportCsv.ts", new: { start: 1, end: 4 } }];
    report.blocks.push({
      ...structuredClone(b1),
      id: "b7",
      title: "exportCsv(): join lines",
      ranges: [{ path: "src/export/exportCsv.ts", new: { start: 5, end: 6 } }],
    });
    report.groups.find((g) => g.id === "g-ac2")!.blockIds.push("b7");
    mockReportServer({ report });
    renderAt();
    await screen.findByTestId("diff-view");
    fireEvent.click(sidebarItem("exportCsv(): new function"));
    await waitFor(() =>
      expect(screen.getByTestId("diff-view")).toHaveTextContent(
        "src/export/exportCsv.ts",
      ),
    );

    const viewport = (scrollTop: number) => ({
      scrollTop,
      viewportHeight: 800,
      anchorTops: new Map([
        ["b1", 0],
        ["b7", 60],
      ]),
      contentHeight: 2000,
    });
    // Reveal on mount, then again once the diff (and its padding) arrives.
    act(() => {
      mocks.diff?.onRevealed(0);
      mocks.diff?.onViewport(viewport(0));
      mocks.diff?.onRevealed(40);
      mocks.diff?.onViewport(viewport(40));
    });
    expect(sidebarItem("exportCsv(): new function")).toHaveAttribute(
      "aria-current",
      "true",
    );

    // A real scroll by the reader moves the active block again.
    act(() => mocks.diff?.onViewport(viewport(300)));
    expect(sidebarItem("exportCsv(): join lines")).toHaveAttribute(
      "aria-current",
      "true",
    );
  });
});
