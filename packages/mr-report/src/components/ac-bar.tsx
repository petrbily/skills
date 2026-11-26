import { cn } from "../lib/cn";

import { acCoverage, totalUncovered } from "../report/derive";
import type { Report } from "../report/schema";
import { plural } from "./copy";

type Tone = "ok" | "warning" | "neutral";

const UNREADABLE: Record<NonNullable<Report["ticket"]["reason"]>, string> = {
  "acli-missing": "acli is not installed",
  "not-logged-in": "acli is not logged in",
  "not-found": "not found, or no access",
};

const TONE: Record<Tone, string> = {
  ok: "border-border bg-surface-raised text-content",
  warning: "border-warning bg-warning/15 text-content",
  neutral: "border-border bg-surface-sunken text-content-muted",
};

function Chip(props: {
  tone: Tone;
  label: string;
  title?: string;
  pressed?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      data-tone={props.tone}
      title={props.title}
      aria-pressed={props.pressed}
      onClick={props.onClick}
      className={cn(
        "rounded-control border px-2.5 py-1 text-xs whitespace-nowrap",
        TONE[props.tone],
        props.pressed && "ring-accent ring-2",
      )}
    >
      {props.label}
    </button>
  );
}

function Note({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span
      data-tone={tone}
      className={cn("rounded-control border px-2.5 py-1 text-xs", TONE[tone])}
    >
      {children}
    </span>
  );
}

/**
 * One chip per acceptance criterion, saying how many blocks touch it, plus the
 * states a reviewer needs to know about: no ticket, unreadable ticket, no ACs,
 * Figma not read, and changes without a note.
 */
export function AcBar(props: {
  report: Report;
  highlightedAcId: string | null;
  onSelectAc: (acId: string) => void;
  onSelectUncovered: () => void;
  /** In a single commit's view, untouched ACs are expected, not a warning. */
  scope?: "mr" | "commit";
}) {
  const { report } = props;
  const { ticket } = report;
  const coverage = acCoverage(report);
  const uncovered = totalUncovered(report);
  const fromParent = ticket.acSource === "parent";
  const highlighted = coverage.find((c) => c.ac.id === props.highlightedAcId);

  let ticketNote: string | null = null;
  if (ticket.status === "no-key") ticketNote = "No Jira task found";
  else if (ticket.status === "none") ticketNote = "No Jira task for this MR";
  else if (ticket.status === "not-readable") {
    ticketNote = `Jira task ${ticket.key ?? ""} could not be read`;
    if (ticket.reason) ticketNote += `: ${UNREADABLE[ticket.reason]}`;
  } else if (ticket.acs.length === 0) ticketNote = `No ACs found in ${ticket.key ?? ""}`;

  return (
    <div className="border-border border-b px-4 py-2">
      <div className="flex flex-wrap items-center gap-2">
        {ticketNote && <Note tone="neutral">{ticketNote}</Note>}
        {fromParent && (
          <span className="text-content-muted text-xs">
            ACs from parent {ticket.parentKey}
          </span>
        )}
        {coverage.map(({ ac, blockIds }) => {
          const touched = blockIds.length > 0;
          let label = `${ac.id} · touched by ${plural(blockIds.length, "block")}`;
          let tone: Tone = "ok";
          if (!touched && props.scope === "commit") {
            label = `${ac.id} · not touched in this commit`;
            tone = "neutral";
          } else if (!touched && fromParent) {
            label = `${ac.id} · not touched in this MR`;
            tone = "neutral";
          } else if (!touched) {
            label = `${ac.id} · nothing touches it`;
            tone = "warning";
          }
          return (
            <Chip
              key={ac.id}
              tone={tone}
              label={label}
              title={ac.text}
              pressed={props.highlightedAcId === ac.id}
              onClick={() => props.onSelectAc(ac.id)}
            />
          );
        })}
        {uncovered > 0 && (
          <Chip
            tone="warning"
            label={`${plural(uncovered, "change")} without a note`}
            onClick={props.onSelectUncovered}
          />
        )}
        {report.figma.status === "unavailable" && (
          <Note tone="neutral">Figma not read</Note>
        )}
      </div>
      {highlighted && (
        <p className="text-content-muted mt-2 text-xs">
          {highlighted.ac.id}: {highlighted.ac.text}
        </p>
      )}
    </div>
  );
}
