const KEY = /^[A-Za-z][A-Za-z0-9_]*-[0-9]+$/;

/**
 * The Jira key from what the user gave for the ticket: a key (`PROJ-123`, any
 * case) or a Jira link (`…/browse/PROJ-123`, `…?selectedIssue=PROJ-123`).
 * Null for anything else.
 */
export function parseTicketArg(arg: string): string | null {
  const text = arg.trim();
  if (KEY.test(text)) return text.toUpperCase();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const fromPath = /\/browse\/([^/?#]+)/.exec(url.pathname)?.[1];
  const candidate = fromPath ?? url.searchParams.get("selectedIssue") ?? "";
  return KEY.test(candidate) ? candidate.toUpperCase() : null;
}
