import { type Preference } from "../theme";
import { HorizonIcon, MonitorIcon, MoonIcon, SunIcon } from "./icons";
import {
  type SegmentDisplay,
  type SegmentOption,
  type SegmentTone,
  Segmented,
} from "./segmented";

export type SwitchDisplay = SegmentDisplay;

const OPTIONS: SegmentOption<Preference>[] = [
  { value: "light", label: "Light", icon: <SunIcon /> },
  { value: "dark", label: "Dark", icon: <MoonIcon /> },
  {
    value: "system",
    label: "System",
    icon: <MonitorIcon />,
    description: "Match your operating system",
  },
  {
    // "Sun" rather than "Follow the sun" so icons and labels together still fit
    // a 360px-wide phone; the tooltip carries the full meaning.
    value: "sun",
    label: "Sun",
    icon: <HorizonIcon />,
    description: "Light from sunrise to sunset, dark at night",
  },
];

interface ThemeSwitchProps {
  value: Preference;
  onChange: (value: Preference, origin: { x: number; y: number }) => void;
  display?: SwitchDisplay;
  tone?: SegmentTone;
}

export function ThemeSwitch({
  value,
  onChange,
  display = "icon-label",
  tone,
}: ThemeSwitchProps) {
  return (
    <Segmented
      label="Appearance"
      name="appearance"
      value={value}
      onChange={onChange}
      options={OPTIONS}
      display={display}
      tone={tone}
    />
  );
}
