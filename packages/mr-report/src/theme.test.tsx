import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ReportHeader } from "./components/report-header";
import { fixtureReport } from "./test/fixture";
import { AppearanceSwitch, ThemeProvider } from "./theme";

const PREFERENCE_KEY = "daylight:preference";
const SCHEDULE_KEY = "daylight:schedule";

/** In-memory storage: Node 25+ shadows jsdom's localStorage with an unusable one. */
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

function stubSystem(dark: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: query === "(prefers-color-scheme: dark)" ? dark : false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

const isDark = () => document.documentElement.classList.contains("dark");

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  document.documentElement.classList.remove("dark");
});
afterEach(() => vi.unstubAllGlobals());

describe("AppearanceSwitch", () => {
  it("offers Light, Dark, System and Sun, starting on System", () => {
    stubSystem(true);
    render(
      <ThemeProvider>
        <AppearanceSwitch />
      </ThemeProvider>,
    );
    expect(screen.getByRole("group", { name: "Appearance" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(screen.getByRole("radio", { name: "System" })).toBeChecked();
    expect(isDark()).toBe(true);
  });

  it("switches and remembers the choice", () => {
    stubSystem(false);
    render(
      <ThemeProvider>
        <AppearanceSwitch />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(isDark()).toBe(true);
    expect(localStorage.getItem(PREFERENCE_KEY)).toBe("dark");
  });

  it("sits in the report header", () => {
    stubSystem(false);
    render(
      <ThemeProvider>
        <ReportHeader
          report={fixtureReport}
          contextOpen={false}
          onToggleContext={vi.fn()}
        />
      </ThemeProvider>,
    );
    expect(screen.getByRole("group", { name: "Appearance" })).toBeInTheDocument();
  });
});

describe("pre-paint script in index.html", () => {
  const html = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"),
    "utf8",
  );
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  // The inline script exactly as the browser runs it, before the app loads.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const prePaint = new Function(script) as () => void;
  const run = () => prePaint();

  it("follows the system when nothing is chosen yet", () => {
    stubSystem(true);
    run();
    expect(isDark()).toBe(true);
  });

  it("applies a remembered fixed choice", () => {
    stubSystem(true);
    localStorage.setItem(PREFERENCE_KEY, "light");
    run();
    expect(isDark()).toBe(false);
  });

  it("uses the cached sun schedule while it is still valid", () => {
    stubSystem(false);
    localStorage.setItem(PREFERENCE_KEY, "sun");
    localStorage.setItem(
      SCHEDULE_KEY,
      JSON.stringify({ theme: "dark", until: Date.now() + 60_000 }),
    );
    run();
    expect(isDark()).toBe(true);
  });
});
