import {
  type ThemeController,
  ThemeSwitch,
  useThemePreference,
} from "@skills/daylight/react";
import { type ReactNode, createContext, useContext } from "react";

const ThemeContext = createContext<ThemeController | null>(null);

/**
 * The viewer's theme: Light, Dark, System or Sun (from @skills/daylight),
 * remembered in the browser. Defaults to System, as the viewer always did.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const controller = useThemePreference({ fallback: "system" });
  return <ThemeContext.Provider value={controller}>{children}</ThemeContext.Provider>;
}

/** The compact Appearance switch; renders nothing outside a ThemeProvider. */
export function AppearanceSwitch() {
  const theme = useContext(ThemeContext);
  if (!theme) return null;
  return <ThemeSwitch value={theme.preference} onChange={theme.choose} display="icon" />;
}
