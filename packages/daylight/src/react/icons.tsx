import { type ReactNode } from "react";

/** 24-unit line icons drawn in `currentColor`, so they follow the text they sit beside. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-4 shrink-0"
    >
      {children}
    </svg>
  );
}

export function SunIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </Icon>
  );
}

export function MoonIcon() {
  return (
    <Icon>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
    </Icon>
  );
}

export function MonitorIcon() {
  return (
    <Icon>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M12 16v4M8 20h8" />
    </Icon>
  );
}

/** A sun on the horizon: the theme that follows sunrise and sunset. */
export function HorizonIcon() {
  return (
    <Icon>
      <path d="M7 17a5 5 0 0 1 10 0" />
      <path d="M2.5 17h19M12 5.5v3M5.6 10.6l1.4 1.4M18.4 10.6 17 12M7 20.5h10" />
    </Icon>
  );
}
