import { type ReactNode } from "react";

/** What each segment shows. Icon-only segments keep their label for screen readers and as a tooltip. */
export type SegmentDisplay = "icon" | "icon-label" | "label";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  /** Longer explanation, shown as a tooltip. */
  description?: string;
}

/** The colour classes; layout stays in the component. */
export interface SegmentTone {
  /** The pill's outline. */
  track: string;
  /** Each segment: text, checked background and text, focus outline. */
  item: string;
  /** The optional visible label. */
  label: string;
}

/** Colours from the design tokens (border-border, text-content-muted, …) that apps here define. */
export const TOKEN_TONE: SegmentTone = {
  track: "border-border",
  item: "text-content-muted has-checked:bg-content has-checked:text-surface has-focus-visible:outline-focus-ring",
  label: "text-content-muted",
};

interface SegmentedProps<T extends string> {
  label: string;
  showLabel?: boolean;
  name: string;
  value: T;
  options: SegmentOption<T>[];
  display?: SegmentDisplay;
  onChange: (value: T, origin: { x: number; y: number }) => void;
  tone?: SegmentTone;
}

const PADDING: Record<SegmentDisplay, string> = {
  icon: "size-8 justify-center",
  // Tight enough for all four theme options to fit a 360px phone inside its gutters.
  "icon-label": "gap-1 py-1.5 pr-3 pl-2.5",
  label: "px-4 py-1.5",
};

/**
 * A row of radio buttons styled as one pill. Native radios give arrow-key
 * navigation and a single tab stop for free.
 */
export function Segmented<T extends string>({
  label,
  showLabel = false,
  name,
  value,
  options,
  display = "label",
  onChange,
  tone = TOKEN_TONE,
}: SegmentedProps<T>) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="sr-only">{label}</legend>
      {showLabel && (
        <span className={`${tone.label} text-sm`} aria-hidden="true">
          {label}
        </span>
      )}
      <div className={`${tone.track} flex w-fit rounded-full border p-1`}>
        {options.map((option) => {
          // An option without an icon cannot be icon-only; it falls back to its label.
          const shown = option.icon ? display : "label";
          return (
            <label
              key={option.value}
              title={option.description ?? (shown === "icon" ? option.label : undefined)}
              className={[
                tone.item,
                "relative flex cursor-pointer items-center rounded-full text-sm font-medium whitespace-nowrap transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
                PADDING[shown],
              ].join(" ")}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={value === option.value}
                onChange={(event) => {
                  const rect = event.currentTarget.parentElement?.getBoundingClientRect();
                  onChange(
                    option.value,
                    rect
                      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
                      : { x: 0, y: 0 },
                  );
                }}
                className="sr-only"
              />
              {shown !== "label" && option.icon}
              {shown === "icon" ? (
                <span className="sr-only">{option.label}</span>
              ) : (
                option.label
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
