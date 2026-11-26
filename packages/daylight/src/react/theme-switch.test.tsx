// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";

import { type SwitchDisplay, ThemeSwitch } from "./theme-switch";

const NAMES = ["Light", "Dark", "System", "Sun"];

function renderSwitch(display: SwitchDisplay, onChange = vi.fn()) {
  const view = render(<ThemeSwitch value="sun" onChange={onChange} display={display} />);
  const labels = NAMES.map((name) =>
    screen.getByRole("radio", { name }).closest("label"),
  );
  return { ...view, labels, onChange };
}

describe("ThemeSwitch", () => {
  it.each<SwitchDisplay>(["icon", "icon-label", "label"])(
    "keeps every option named and reachable in %s mode",
    (display) => {
      renderSwitch(display);
      expect(screen.getByRole("group", { name: "Appearance" })).toBeInTheDocument();
      expect(screen.getAllByRole("radio")).toHaveLength(4);
      expect(screen.getByRole("radio", { name: "Sun" })).toBeChecked();
    },
  );

  it("shows icons only, with names hidden visually and offered as tooltips", () => {
    const { labels } = renderSwitch("icon");
    for (const [i, label] of labels.entries()) {
      expect(label?.querySelector("svg")).not.toBeNull();
      expect(label?.querySelector(".sr-only:not(input)")).toHaveTextContent(
        NAMES[i] ?? "",
      );
      expect(label).toHaveAttribute("title");
    }
  });

  it("shows icons next to visible labels", () => {
    const { labels } = renderSwitch("icon-label");
    for (const label of labels) {
      expect(label?.querySelector("svg")).not.toBeNull();
      expect(label?.querySelector(".sr-only:not(input)")).toBeNull();
    }
  });

  it("shows labels without icons", () => {
    const { container } = renderSwitch("label");
    expect(container.querySelector("svg")).toBeNull();
  });

  it("explains the two automatic options in a tooltip", () => {
    const { labels } = renderSwitch("label");
    expect(labels[2]).toHaveAttribute("title", "Match your operating system");
    expect(labels[3]).toHaveAttribute(
      "title",
      "Light from sunrise to sunset, dark at night",
    );
  });

  it("reports the chosen preference", () => {
    const { onChange } = renderSwitch("icon");
    fireEvent.click(screen.getByRole("radio", { name: "System" }));
    expect(onChange).toHaveBeenCalledWith("system", expect.any(Object));
  });
});
