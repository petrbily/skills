// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";

import { Segmented } from "./segmented";
import { ThemeSwitch } from "./theme-switch";

const OPTIONS = [
  { value: "a", label: "A" },
  { value: "b", label: "B" },
];

const track = (container: HTMLElement) => container.querySelector("fieldset > div");

describe("Segmented colours", () => {
  it("uses the shared design tokens by default", () => {
    const { container } = render(
      <Segmented
        label="Pick"
        name="pick"
        value="a"
        options={OPTIONS}
        onChange={vi.fn()}
      />,
    );
    expect(track(container)).toHaveClass("border-border");
    expect(screen.getByText("A").closest("label")).toHaveClass("text-content-muted");
  });

  it("takes an app's own colours instead", () => {
    const tone = {
      track: "border-line",
      item: "text-muted has-checked:bg-ink has-checked:text-sky",
      label: "text-muted",
    };
    const { container } = render(
      <Segmented
        label="Pick"
        name="pick"
        value="a"
        options={OPTIONS}
        onChange={vi.fn()}
        tone={tone}
      />,
    );
    expect(track(container)).toHaveClass("border-line");
    expect(track(container)).not.toHaveClass("border-border");
    expect(screen.getByText("A").closest("label")).toHaveClass("has-checked:bg-ink");
  });

  it("passes the colours on from the theme switch", () => {
    const { container } = render(
      <ThemeSwitch
        value="system"
        onChange={vi.fn()}
        tone={{ track: "border-line", item: "text-muted", label: "text-muted" }}
      />,
    );
    expect(track(container)).toHaveClass("border-line");
  });
});
