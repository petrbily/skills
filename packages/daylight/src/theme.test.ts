import { PREFERENCE_KEY, loadPreference, resolveTheme, watchSystemTheme } from "./theme";

describe("resolveTheme", () => {
  const now = { system: "dark", sun: "light" } as const;

  it("passes fixed choices through", () => {
    expect(resolveTheme("light", now)).toBe("light");
    expect(resolveTheme("dark", now)).toBe("dark");
  });

  it("follows the operating system for system", () => {
    expect(resolveTheme("system", now)).toBe("dark");
    expect(resolveTheme("system", { ...now, system: "light" })).toBe("light");
  });

  it("follows the sun for sun", () => {
    expect(resolveTheme("sun", now)).toBe("light");
    expect(resolveTheme("sun", { ...now, sun: "dark" })).toBe("dark");
  });
});

describe("loadPreference", () => {
  afterEach(() => vi.unstubAllGlobals());

  function storing(value: string | null) {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => (key === PREFERENCE_KEY ? value : null),
    });
  }

  it("reads every known preference back", () => {
    for (const preference of ["light", "dark", "system", "sun"]) {
      storing(preference);
      expect(loadPreference()).toBe(preference);
    }
  });

  it("defaults to the sun for missing or unknown values", () => {
    storing(null);
    expect(loadPreference()).toBe("sun");
    storing("auto");
    expect(loadPreference()).toBe("sun");
  });

  it("falls back to the preference an app asks for", () => {
    expect(loadPreference("system")).toBe("system");
    storing("auto");
    expect(loadPreference("system")).toBe("system");
  });

  it("defaults to the sun when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
    });
    expect(loadPreference()).toBe("sun");
  });
});

describe("watchSystemTheme", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reports operating-system switches until stopped", () => {
    const listeners = new Set<(event: { matches: boolean }) => void>();
    vi.stubGlobal("window", {
      matchMedia: (query: string) => {
        expect(query).toBe("(prefers-color-scheme: dark)");
        return {
          addEventListener: (
            _: string,
            listener: (event: { matches: boolean }) => void,
          ) => listeners.add(listener),
          removeEventListener: (
            _: string,
            listener: (event: { matches: boolean }) => void,
          ) => listeners.delete(listener),
        };
      },
    });
    const seen: string[] = [];
    const stop = watchSystemTheme((theme) => seen.push(theme));

    listeners.forEach((listener) => listener({ matches: true }));
    listeners.forEach((listener) => listener({ matches: false }));
    stop();
    listeners.forEach((listener) => listener({ matches: true }));

    expect(seen).toEqual(["dark", "light"]);
    expect(listeners.size).toBe(0);
  });
});
