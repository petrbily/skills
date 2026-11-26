import { cn } from "../lib/cn";

import type { CommitView, Report } from "../report/schema";
import { AppearanceSwitch } from "../theme";
import { safeHref } from "./copy";

function ExternalLink({
  href,
  children,
}: {
  href: string | undefined;
  children: string;
}) {
  const safe = safeHref(href);
  if (!safe) return null;
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent shrink-0 text-xs whitespace-nowrap underline-offset-2 hover:underline"
    >
      {children}
    </a>
  );
}

/**
 * Built like the Appearance switch next to it (a bordered, rounded-full track
 * with p-1 around an h-8 segment), so the two read as one row of controls.
 */
function ContextButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="border-border focus-visible:outline-focus-ring rounded-full border p-1 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <span
        className={cn(
          "flex h-8 items-center rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors",
          open ? "bg-content text-surface" : "text-content-muted hover:bg-surface-sunken",
        )}
      >
        Context
      </span>
    </button>
  );
}

/** MR identity, links out, snapshot info, and the MR/ticket text on demand. */
export function ReportHeader(props: {
  report: Report;
  contextOpen: boolean;
  onToggleContext: () => void;
}) {
  const { mr, ticket, figma, generatedAt } = props.report;
  return (
    <header className="border-border border-b px-4 py-3">
      {/* One line: the left side shortens with "…", the controls never wrap. */}
      <div data-header-row className="flex items-center gap-4">
        <div className="flex min-w-0 flex-1 items-baseline gap-x-3">
          <h1 title={mr.title} className="min-w-0 truncate text-base font-semibold">
            {mr.title}
          </h1>
          <span className="text-content-muted shrink-0 text-sm">!{mr.iid}</span>
          {ticket.key && (
            <span className="text-content-muted shrink-0 text-sm">{ticket.key}</span>
          )}
          {ticket.key && ticket.summary && (
            <span
              title={ticket.summary}
              // Gives way before the title does.
              className="text-content-muted min-w-0 shrink-[3] truncate text-sm"
            >
              · {ticket.summary}
            </span>
          )}
          <ExternalLink href={mr.url}>Open MR</ExternalLink>
          <ExternalLink href={ticket.url}>Open ticket</ExternalLink>
          {figma.status === "read" &&
            figma.frames.map((frame) => (
              <ExternalLink key={frame.url} href={frame.url}>
                {`Figma: ${frame.title || "frame"}`}
              </ExternalLink>
            ))}
        </div>
        <div data-header-controls className="flex shrink-0 items-center gap-3">
          <span className="text-content-subtle text-xs whitespace-nowrap">
            {mr.headSha.slice(0, 7)} · {new Date(generatedAt).toLocaleString()}
          </span>
          <AppearanceSwitch />
          <ContextButton open={props.contextOpen} onToggle={props.onToggleContext} />
        </div>
      </div>
      {props.contextOpen && (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <section>
            <h2 className="text-content-subtle mb-1 text-[11px] tracking-wide uppercase">
              MR description
            </h2>
            <pre className="bg-surface-sunken rounded-control max-h-64 overflow-auto p-2 text-xs whitespace-pre-wrap">
              {mr.description || "(empty)"}
            </pre>
          </section>
          <section>
            <h2 className="text-content-subtle mb-1 text-[11px] tracking-wide uppercase">
              Ticket
            </h2>
            <pre className="bg-surface-sunken rounded-control max-h-64 overflow-auto p-2 text-xs whitespace-pre-wrap">
              {ticket.descriptionMarkdown || "(not available)"}
            </pre>
          </section>
        </div>
      )}
    </header>
  );
}

/** The selected commit: who, when, and the full message as plain text. */
export function CommitMessage({ commit }: { commit: CommitView }) {
  const [title, ...rest] = commit.message.split("\n");
  const body = rest.join("\n").trim();
  return (
    <section className="border-border bg-surface-sunken border-b px-4 py-2 text-xs">
      <p className="text-content-muted">
        Commit <span className="font-mono">{commit.sha.slice(0, 7)}</span> ·{" "}
        {commit.author} · {new Date(commit.authoredAt).toLocaleString()}
        {commit.isMerge ? " · merge" : ""}
      </p>
      <p className="text-content mt-1 font-semibold">{title}</p>
      {body && (
        <pre className="text-content mt-1 max-h-40 overflow-auto font-sans whitespace-pre-wrap">
          {body}
        </pre>
      )}
    </section>
  );
}
