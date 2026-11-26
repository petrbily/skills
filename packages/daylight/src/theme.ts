import { type Coordinates, HORIZON, nextCrossing, sunAltitude } from "./solar";

export type Theme = "light" | "dark";
/** What the person picked: a fixed theme, the operating system's, or the sun's. */
export type Preference = Theme | "system" | "sun";

const PREFERENCES: readonly Preference[] = ["light", "dark", "system", "sun"];

/**
 * localStorage keys. The pre-paint script in index.html reads the same two, so
 * rename them in both places or not at all.
 */
export const PREFERENCE_KEY = "daylight:preference";
export const SCHEDULE_KEY = "daylight:schedule";

export interface Schedule {
  theme: Theme;
  /** Epoch milliseconds at which `theme` stops being true. */
  until: number;
}

/** The theme a preference calls for, given what the system and the sun say right now. */
export function resolveTheme(
  preference: Preference,
  { system, sun }: { system: Theme; sun: Theme },
): Theme {
  if (preference === "system") return system;
  if (preference === "sun") return sun;
  return preference;
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** The theme the operating system asks for. */
export function systemTheme(): Theme {
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

/**
 * Calls `onChange` whenever the operating system switches theme, which on most
 * systems can itself be scheduled. Returns a function that stops watching.
 */
export function watchSystemTheme(onChange: (theme: Theme) => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  const listener = (event: MediaQueryListEvent) =>
    onChange(event.matches ? "dark" : "light");
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** Dark whenever the sun is below `threshold` degrees. */
export function themeAt(date: Date, where: Coordinates, threshold = HORIZON): Theme {
  return sunAltitude(date, where) >= threshold ? "light" : "dark";
}

export interface ApplyOptions {
  /** Viewport point the new theme grows out of, e.g. the sun or the clicked button. */
  origin?: { x: number; y: number };
}

/**
 * Puts `theme` on <html> the way Tailwind's class strategy expects:
 *
 *   @custom-variant dark (&:where(.dark, .dark *));
 *
 * With an `origin` and View Transitions support, the new theme is revealed as
 * a circle growing from that point; otherwise it switches instantly.
 */
export function applyTheme(theme: Theme, { origin }: ApplyOptions = {}): void {
  const root = document.documentElement;
  if (root.classList.contains("dark") === (theme === "dark")) return;

  const update = () => {
    root.classList.toggle("dark", theme === "dark");
    root.style.colorScheme = theme;
  };

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!origin || reduceMotion || typeof document.startViewTransition !== "function") {
    update();
    return;
  }
  root.style.setProperty("--reveal-x", `${origin.x}px`);
  root.style.setProperty("--reveal-y", `${origin.y}px`);
  document.startViewTransition(update);
}

export interface WatchOptions {
  onChange: (theme: Theme) => void;
  threshold?: number;
  /** Injectable for tests. */
  now?: () => Date;
}

/** Longest single wait. Timers drift or freeze while a laptop sleeps. */
const MAX_WAIT = 3_600_000;

/**
 * Keeps calling `onChange` with the theme the sun calls for at `where`.
 *
 * It does not poll. It computes the next sunrise or sunset and sets one timer
 * for it, capped at an hour, and re-checks whenever the tab becomes visible
 * again. Each result is cached so the pre-paint script can use it on the next
 * load. Returns a function that stops watching.
 */
export function watchDaylight(
  where: Coordinates,
  { onChange, threshold = HORIZON, now = () => new Date() }: WatchOptions,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: Theme | undefined;

  const evaluate = () => {
    clearTimeout(timer);
    const at = now();
    const theme = themeAt(at, where, threshold);
    const next = nextCrossing(at, where, threshold);
    // No crossing within two days means polar day or night; look again later.
    const until = next ? next.at.getTime() : at.getTime() + 6 * MAX_WAIT;

    saveSchedule({ theme, until });
    if (theme !== last) {
      last = theme;
      onChange(theme);
    }
    // One second past the crossing, so the sun is clearly on the other side.
    const wait = Math.min(Math.max(until - at.getTime() + 1000, 1000), MAX_WAIT);
    timer = setTimeout(evaluate, wait);
  };

  const onVisible = () => {
    if (document.visibilityState === "visible") evaluate();
  };

  evaluate();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

function saveSchedule(schedule: Schedule): void {
  try {
    localStorage.setItem(SCHEDULE_KEY, JSON.stringify(schedule));
  } catch {
    // Storage can be unavailable (private mode, blocked site data). The cache
    // only prevents a flash on reload, so losing it is harmless.
  }
}

/** The stored preference, or `fallback` (an app's default) when there is none. */
export function loadPreference(fallback: Preference = "sun"): Preference {
  try {
    const stored = localStorage.getItem(PREFERENCE_KEY);
    const known = PREFERENCES.find((preference) => preference === stored);
    if (known) return known;
  } catch {
    // Fall through to the default.
  }
  return fallback;
}

export function savePreference(preference: Preference): void {
  try {
    localStorage.setItem(PREFERENCE_KEY, preference);
  } catch {
    // Not remembered across reloads; the current page still honours it.
  }
}
