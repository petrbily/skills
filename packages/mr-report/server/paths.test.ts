// @vitest-environment node
import { describe, expect, it } from "vitest";

import { resolveInside, shellQuote } from "./paths";

describe("resolveInside", () => {
  it("resolves a relative path below the root", () => {
    expect(resolveInside("/r", "files/new/a b#1.ts")).toBe("/r/files/new/a b#1.ts");
  });

  it.each(["../x", "files/../../x", "/etc/passwd", "a\0b", "a\\..\\b", "", "files/./x"])(
    "rejects %j",
    (rel) => {
      expect(resolveInside("/r", rel)).toBeNull();
    },
  );
});

describe("shellQuote", () => {
  it("leaves plain ref names alone", () => {
    expect(shellQuote("feature/PROJ-1_x.y")).toBe("feature/PROJ-1_x.y");
  });

  it("single-quotes anything a shell would interpret", () => {
    expect(shellQuote("feature/$(id)")).toBe("'feature/$(id)'");
    expect(shellQuote("a;b")).toBe("'a;b'");
  });

  it("escapes embedded single quotes", () => {
    expect(shellQuote("it's")).toBe("'it'\\''s'");
  });
});
