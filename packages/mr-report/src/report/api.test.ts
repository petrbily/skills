import { afterEach, describe, expect, it, vi } from "vitest";

import { cloneFixture, fixtureReport } from "../test/fixture";
import {
  ReportLoadError,
  fetchFileContent,
  fetchReport,
  fetchReportList,
  fileContentUrl,
} from "./api";

const SNAP = "20261111T120000Z-abc1234";

function mockFetch(status: number, body: unknown) {
  const fetchMock = vi.fn((_url: string) =>
    Promise.resolve(
      new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fileContentUrl", () => {
  it("encodes each path segment", () => {
    expect(
      fileContentUrl("sample-app", 42, SNAP, "new", "src/expenses/renamed file.ts"),
    ).toBe(`/reports/sample-app/mr-42/${SNAP}/files/new/src/expenses/renamed%20file.ts`);
  });

  it("encodes # and ? so they stay part of the file name", () => {
    expect(
      fileContentUrl("sample-app", 42, SNAP, "old", "src/expenses/old name#1.ts"),
    ).toBe(`/reports/sample-app/mr-42/${SNAP}/files/old/src/expenses/old%20name%231.ts`);
    expect(fileContentUrl("a b", 1, SNAP, "new", "q?.ts")).toBe(
      `/reports/a%20b/mr-1/${SNAP}/files/new/q%3F.ts`,
    );
  });
});

describe("fetchReport", () => {
  it("returns a valid report", async () => {
    const fetchMock = mockFetch(200, fixtureReport);
    await expect(fetchReport("sample-app", 42, SNAP)).resolves.toEqual(fixtureReport);
    expect(fetchMock).toHaveBeenCalledWith(
      `/reports/sample-app/mr-42/${SNAP}/report.json`,
    );
  });

  it("throws ReportLoadError with the issues for an invalid report", async () => {
    const broken = cloneFixture();
    broken.blocks[0]!.why.acIds = ["AC9"];
    mockFetch(200, broken);
    const error = await fetchReport("sample-app", 42, SNAP).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ReportLoadError);
    expect((error as ReportLoadError).issues.some((i) => i.message.includes("AC9"))).toBe(
      true,
    );
  });

  it("throws ReportLoadError when the report does not exist", async () => {
    mockFetch(404, "Not found");
    await expect(fetchReport("sample-app", 42, SNAP)).rejects.toThrow("Report not found");
  });
});

describe("fetchFileContent", () => {
  it("returns the text, or null when the side does not exist", async () => {
    mockFetch(200, "export const a = 1;\n");
    await expect(fetchFileContent("sample-app", 42, SNAP, "new", "a.ts")).resolves.toBe(
      "export const a = 1;\n",
    );
    mockFetch(404, "Not found");
    await expect(
      fetchFileContent("sample-app", 42, SNAP, "new", "a.ts"),
    ).resolves.toBeNull();
  });
});

describe("fetchReportList", () => {
  it("returns the server's list", async () => {
    const list = [{ project: "p", iid: 1, title: "t", snapshots: [] }];
    const fetchMock = mockFetch(200, list);
    await expect(fetchReportList()).resolves.toEqual(list);
    expect(fetchMock).toHaveBeenCalledWith("/api/reports");
  });
});
