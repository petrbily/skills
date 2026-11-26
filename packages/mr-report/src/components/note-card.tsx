import { cn } from "../lib/cn";
import type { ReactNode } from "react";

import type { Block, CodeRef } from "../report/schema";
import { CHANGE_LABEL, plural } from "./copy";

const WHY_LABEL = {
  mr: "MR description",
  ticket: "Ticket",
  figma: "Figma",
  commit: "Commit message",
  inferred: "Inferred from code",
  none: "No stated reason",
} as const;

function Warn({ children }: { children: string }) {
  return (
    <span data-tone="warning" className="bg-warning/20 rounded px-1 font-medium">
      {children}
    </span>
  );
}

function RefList(props: { refs: CodeRef[]; onOpenRef: (ref: CodeRef) => void }) {
  return (
    <>
      {props.refs.map((ref) => {
        const label = `${ref.path}:${ref.line}`;
        return ref.inMr ? (
          <button
            key={label}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              props.onOpenRef(ref);
            }}
            className="text-accent font-mono break-all underline-offset-2 hover:underline"
          >
            {label}
          </button>
        ) : (
          <span key={label} className="font-mono break-all">
            {label}
          </span>
        );
      })}
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
      <span className="text-content-subtle text-[11px] tracking-wide uppercase">
        {label}
      </span>
      {children}
    </div>
  );
}

/** One block's note: what it does, why, whether it is tested, who calls it. */
export function NoteCard(props: {
  block: Block;
  active: boolean;
  onSelect: () => void;
  onOpenRef: (ref: CodeRef) => void;
}) {
  const { block } = props;
  const { why, tests, callers } = block;
  return (
    <article
      data-block-id={block.id}
      aria-current={props.active ? "true" : undefined}
      onClick={props.onSelect}
      className={cn(
        "rounded-card border-l-accent/40 bg-surface-raised text-content cursor-pointer space-y-1.5 border-l-4 p-3 text-sm shadow-sm",
        props.active && "border-l-accent bg-accent-subtle",
      )}
    >
      <header className="flex items-start justify-between gap-2">
        <h3 className="leading-snug font-semibold">{block.title}</h3>
        <span className="text-content-muted shrink-0 text-[11px]">
          {CHANGE_LABEL[block.change]}
        </span>
      </header>
      <p>{block.what}</p>
      <div className="text-content-muted space-y-1 text-xs">
        <Row label="Why">
          {why.source === "ac" ? (
            <span className="text-content font-medium">{why.acIds.join(", ")}</span>
          ) : why.source === "none" ? (
            <Warn>{WHY_LABEL.none}</Warn>
          ) : (
            <span className="text-content font-medium">
              {why.source === "commit" && why.commit
                ? `Commit ${why.commit.slice(0, 7)}`
                : WHY_LABEL[why.source]}
            </span>
          )}
          {why.text && <span>{why.text}</span>}
        </Row>
        {tests.status !== "not-applicable" && (
          <Row label="Tests">
            {tests.status === "none" ? (
              <Warn>No test found</Warn>
            ) : (
              <RefList refs={tests.refs} onOpenRef={props.onOpenRef} />
            )}
          </Row>
        )}
        {callers && (
          <Row label="Callers">
            {callers.allUpdated ? (
              <span>{plural(callers.count, "caller")}, all updated</span>
            ) : (
              <Warn>{`${plural(callers.count, "caller")}, not all updated`}</Warn>
            )}
            <RefList refs={callers.refs} onOpenRef={props.onOpenRef} />
          </Row>
        )}
        {block.warnings.map((warning) => (
          <p
            key={warning}
            data-tone="warning"
            className="bg-warning/20 rounded px-1.5 py-0.5"
          >
            {warning}
          </p>
        ))}
      </div>
    </article>
  );
}
