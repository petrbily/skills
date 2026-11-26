// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";

import type { Place } from "../location";
import { PREFERENCE_KEY } from "../theme";
import { useThemePreference } from "./use-theme-preference";

/** A controllable prefers-color-scheme; every other query does not match. */
function stubSystem(dark: boolean) {
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const state = { dark };
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: query === "(prefers-color-scheme: dark)" ? state.dark : false,
      addEventListener: (_: string, l: (event: { matches: boolean }) => void) =>
        listeners.add(l),
      removeEventListener: (_: string, l: (event: { matches: boolean }) => void) =>
        listeners.delete(l),
    }),
  });
  return (next: boolean) => {
    state.dark = next;
    listeners.forEach((l) => l({ matches: next }));
  };
}

const prague: Place = {
  name: "Prague",
  timeZone: "Europe/Prague",
  latitude: 50.08,
  longitude: 14.44,
  source: "preset",
};
const isDark = () => document.documentElement.classList.contains("dark");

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

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  document.documentElement.classList.remove("dark");
});

afterEach(() => vi.unstubAllGlobals());

describe("useThemePreference", () => {
  it("starts from the app's fallback and applies the system theme", () => {
    stubSystem(true);
    const { result } = renderHook(() => useThemePreference({ fallback: "system" }));
    expect(result.current.preference).toBe("system");
    expect(result.current.theme).toBe("dark");
    expect(isDark()).toBe(true);
  });

  it("follows the operating system while on System", () => {
    const flip = stubSystem(false);
    renderHook(() => useThemePreference({ fallback: "system" }));
    expect(isDark()).toBe(false);
    act(() => flip(true));
    expect(isDark()).toBe(true);
  });

  it("remembers a chosen fixed theme and stops following the system", () => {
    const flip = stubSystem(true);
    const { result } = renderHook(() => useThemePreference({ fallback: "system" }));
    act(() => result.current.choose("light"));
    expect(isDark()).toBe(false);
    expect(localStorage.getItem(PREFERENCE_KEY)).toBe("light");
    act(() => flip(true));
    expect(isDark()).toBe(false);
  });

  it("prefers a stored choice over the fallback", () => {
    stubSystem(false);
    localStorage.setItem(PREFERENCE_KEY, "dark");
    const { result } = renderHook(() => useThemePreference({ fallback: "system" }));
    expect(result.current.preference).toBe("dark");
    expect(isDark()).toBe(true);
  });

  it("follows the sun at the located place", async () => {
    stubSystem(false);
    const midnight = () => new Date("2026-06-21T22:00:00Z"); // midnight in Prague
    const { result } = renderHook(() =>
      useThemePreference({
        fallback: "system",
        locate: () => Promise.resolve(prague),
        now: midnight,
      }),
    );
    act(() => result.current.choose("sun"));
    await waitFor(() => expect(isDark()).toBe(true));
    expect(result.current.theme).toBe("dark");
  });

  it("is light at noon when following the sun", async () => {
    stubSystem(true);
    localStorage.setItem(PREFERENCE_KEY, "sun");
    const noon = () => new Date("2026-06-21T10:00:00Z");
    renderHook(() =>
      useThemePreference({
        fallback: "system",
        locate: () => Promise.resolve(prague),
        now: noon,
      }),
    );
    await waitFor(() => expect(isDark()).toBe(false));
  });
});
