import { describe, expect, it } from "vitest";

import { isDarkPage, watchDarkClass } from "./dark-class";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("watchDarkClass", () => {
  it("reports when the page's theme class changes, until stopped", async () => {
    const root = document.documentElement;
    root.classList.remove("dark");
    const seen: boolean[] = [];
    const stop = watchDarkClass((dark) => seen.push(dark));

    root.classList.add("dark");
    await tick();
    root.classList.add("unrelated");
    await tick();
    root.classList.remove("dark");
    await tick();
    stop();
    root.classList.add("dark");
    await tick();

    expect(seen).toEqual([true, false]);
    expect(isDarkPage()).toBe(true);
    root.classList.remove("dark", "unrelated");
  });
});
