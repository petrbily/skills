// @vitest-environment node
import { describe, expect, it } from "vitest";

import { findFigmaLinks } from "./links";

describe("findFigmaLinks", () => {
  it("finds design links across texts, dedupes them and stops at a closing parenthesis", () => {
    const a =
      "Design: https://www.figma.com/design/AbC123/Expenses?node-id=1-2 and again";
    const b =
      "(see https://www.figma.com/design/AbC123/Expenses?node-id=1-2) or https://figma.com/proto/X/Y";
    expect(findFigmaLinks(a, b)).toEqual([
      "https://www.figma.com/design/AbC123/Expenses?node-id=1-2",
      "https://figma.com/proto/X/Y",
    ]);
  });

  it("ignores community links and non-figma hosts", () => {
    expect(
      findFigmaLinks(
        "https://www.figma.com/community/file/1 https://notfigma.com/design/x",
      ),
    ).toEqual([]);
  });
});
