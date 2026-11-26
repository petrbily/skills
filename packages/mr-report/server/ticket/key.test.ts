// @vitest-environment node
import { describe, expect, it } from "vitest";

import { parseTicketArg } from "./key";

describe("parseTicketArg", () => {
  it("accepts a Jira key in any case", () => {
    expect(parseTicketArg("PROJ-123")).toBe("PROJ-123");
    expect(parseTicketArg("proj-123")).toBe("PROJ-123");
    expect(parseTicketArg("AB2_X-7")).toBe("AB2_X-7");
  });

  it("takes the key from a Jira link", () => {
    expect(parseTicketArg("https://acme-2.atlassian.net/browse/PROJ-123")).toBe(
      "PROJ-123",
    );
    expect(
      parseTicketArg("https://jira.example.com/browse/proj-9?focusedCommentId=1"),
    ).toBe("PROJ-9");
    expect(
      parseTicketArg(
        "https://acme.atlassian.net/jira/software/projects/PROJ/boards/1?selectedIssue=PROJ-42",
      ),
    ).toBe("PROJ-42");
  });

  it("rejects anything else", () => {
    expect(parseTicketArg("none")).toBeNull();
    expect(parseTicketArg("https://acme.atlassian.net/jira/your-work")).toBeNull();
    expect(parseTicketArg("PROJ 123")).toBeNull();
  });
});
