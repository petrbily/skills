// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  findTicketKey,
  parseMrTarget,
  projectFromMrUrl,
  projectFromRemote,
} from "./target";

describe("parseMrTarget", () => {
  it.each([
    ["!2097", { iid: 2097 }],
    ["MR 2097", { iid: 2097 }],
    ["mr!2097", { iid: 2097 }],
    ["2097", { iid: 2097 }],
    [
      "https://gitlab.com/g/sub/p/-/merge_requests/2097/diffs?x=1",
      { iid: 2097, url: "https://gitlab.com/g/sub/p/-/merge_requests/2097" },
    ],
  ])("parses %s", (target, expected) => {
    expect(parseMrTarget(target)).toEqual(expected);
  });

  it.each(["abc", "!x", "", "MR"])("rejects %j", (target) => {
    expect(() => parseMrTarget(target)).toThrow(
      `Not an MR reference: "${target}". Use !<number>, MR <number>, <number> or a GitLab MR URL.`,
    );
  });
});

describe("findTicketKey", () => {
  it("takes the key from the branch when the title has none", () => {
    expect(findTicketKey("Export to CSV", "feature/abc-1234-export")).toBe("ABC-1234");
  });

  it("prefers the title over the branch", () => {
    expect(findTicketKey("PROJ-7 Export", "feature/abc-1234-export")).toBe("PROJ-7");
  });

  it("returns null when no source has a key", () => {
    expect(findTicketKey("Export", "feature/export", "")).toBeNull();
  });
});

describe("projectFromRemote", () => {
  it.each([
    ["git@gitlab.com:group/sample-app.git", "sample-app"],
    ["https://gitlab.com/group/sub/sample-app.git", "sample-app"],
    ["https://gitlab.com/group/sample-app", "sample-app"],
  ])("%s → %s", (url, expected) => {
    expect(projectFromRemote(url)).toBe(expected);
  });
});

describe("projectFromMrUrl", () => {
  it("uses the full project path, so same-named repos of different groups stay apart", () => {
    expect(
      projectFromMrUrl("https://gitlab.com/clientA/frontend/-/merge_requests/42"),
    ).toBe("clientA--frontend");
    expect(
      projectFromMrUrl("https://gitlab.com/clientB/web/frontend/-/merge_requests/42"),
    ).toBe("clientB--web--frontend");
  });

  it("returns null for something that is not an MR URL", () => {
    expect(projectFromMrUrl("not a url")).toBeNull();
    expect(projectFromMrUrl("https://gitlab.com/a/b")).toBeNull();
  });
});
