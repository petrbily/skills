import { render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DiffViewProps } from "../diff/diff-view";
import { routes } from "../app-routes";
import { mockReportServer } from "../test/mock-server";

vi.mock("../diff/diff-view", () => ({
  DiffView: (props: DiffViewProps) => (
    <div data-testid="diff-view">{props.file.path}</div>
  ),
}));

afterEach(() => vi.unstubAllGlobals());

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe("IndexRoute", () => {
  it("lists reports by project with links to the newest snapshot", async () => {
    mockReportServer({
      list: [
        {
          project: "sample-app",
          iid: 42,
          title: "PROJ-123 Export expense list to CSV",
          snapshots: [
            { id: "b", generatedAt: "2026-11-12T09:00:00.000Z", headSha: "b" },
            { id: "a", generatedAt: "2026-11-11T12:00:00.000Z", headSha: "a" },
          ],
        },
      ],
    });
    renderAt("/");
    const link = await screen.findByRole("link", {
      name: /!42 PROJ-123 Export expense list/,
    });
    expect(link).toHaveAttribute("href", "/r/sample-app/mr-42");
    expect(screen.getByText("sample-app")).toBeInTheDocument();
    expect(screen.getByText("2 snapshots")).toBeInTheDocument();
  });

  it("explains how to create the first report", async () => {
    mockReportServer({ list: [] });
    renderAt("/");
    expect(
      await screen.findByText(
        "No reports yet. Run /mr-report inside a project repository.",
      ),
    ).toBeInTheDocument();
  });
});

describe("LatestRedirect", () => {
  it("opens the newest snapshot of an MR", async () => {
    mockReportServer();
    const router = renderAt("/r/sample-app/mr-42");
    await screen.findByTestId("diff-view");
    expect(router.state.location.pathname).toBe(
      "/r/sample-app/mr-42/20261111T120000Z-abc1234",
    );
  });

  it("says when an MR has no report", async () => {
    mockReportServer({ list: [] });
    renderAt("/r/sample-app/mr-7");
    expect(await screen.findByText("No report for this MR yet.")).toBeInTheDocument();
  });
});
