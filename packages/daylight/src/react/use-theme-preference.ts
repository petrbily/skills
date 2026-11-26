import { useCallback, useEffect, useState } from "react";

import { type Place, estimateFromTimeZone, requestGeolocation } from "../location";
import {
  type Preference,
  type Theme,
  applyTheme,
  loadPreference,
  savePreference,
  systemTheme,
  themeAt,
  watchDaylight,
  watchSystemTheme,
} from "../theme";

export interface ThemeController {
  /** What the person picked (or the app's fallback). */
  preference: Preference;
  /** The theme in effect right now. */
  theme: Theme;
  /** Picks and remembers a preference; `origin` lets the new theme grow from there. */
  choose: (preference: Preference, origin?: { x: number; y: number }) => void;
}

export interface ThemeOptions {
  /** The preference before the person has picked one. */
  fallback?: Preference;
  /** Where the sun is watched from. Defaults to browser geolocation. */
  locate?: () => Promise<Place | null>;
  /** Injectable for tests. */
  now?: () => Date;
}

/**
 * Keeps the page's theme in line with a remembered preference: fixed, the
 * operating system's (live), or the sun's at the person's location (the
 * time-zone estimate until geolocation answers). Applies Tailwind's `.dark`
 * class on <html>. Use it once, near the root of an app.
 */
export function useThemePreference({
  fallback = "sun",
  locate = requestGeolocation,
  now = () => new Date(),
}: ThemeOptions = {}): ThemeController {
  const [preference, setPreference] = useState<Preference>(() =>
    loadPreference(fallback),
  );
  const [theme, setTheme] = useState<Theme>(() => initialTheme(preference, now));

  useEffect(() => {
    const show = (next: Theme) => {
      applyTheme(next);
      setTheme(next);
    };
    if (preference === "light" || preference === "dark") {
      show(preference);
      return;
    }
    if (preference === "system") {
      show(systemTheme());
      return watchSystemTheme(show);
    }
    // The sun: start from the time-zone estimate, refine once located.
    let stop = watchDaylight(estimateFromTimeZone(), { onChange: show, now });
    let cancelled = false;
    void locate().then((place) => {
      if (cancelled || !place) return;
      stop();
      stop = watchDaylight(place, { onChange: show, now });
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [preference, locate, now]);

  const choose = useCallback((next: Preference, origin?: { x: number; y: number }) => {
    savePreference(next);
    // Fixed and system themes are known at once, so they can animate from the
    // clicked button; the sun's arrives from the effect.
    if (next === "light" || next === "dark") applyTheme(next, { origin });
    if (next === "system") applyTheme(systemTheme(), { origin });
    setPreference(next);
  }, []);

  return { preference, theme, choose };
}

function initialTheme(preference: Preference, now: () => Date): Theme {
  if (preference === "light" || preference === "dark") return preference;
  if (preference === "system") return systemTheme();
  return themeAt(now(), estimateFromTimeZone());
}
