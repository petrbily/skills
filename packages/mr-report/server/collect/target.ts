import { CollectError } from "./errors";

/**
 * Accepts the same MR forms as the code-review-log skill: `!2097`, `MR 2097`,
 * `mr!2097`, a bare number, or a GitLab MR URL (anything after the iid is
 * dropped from the returned URL).
 */
export function parseMrTarget(target: string): { iid: number; url?: string } {
  const trimmed = target.trim();
  const fromUrl = /^(https?:\/\/.+\/-\/merge_requests\/(\d+))(?:[/?#].*)?$/.exec(trimmed);
  if (fromUrl) return { iid: Number(fromUrl[2]), url: fromUrl[1] };

  const short = /^(?:mr\s*[!#]?\s*|!)?(\d+)$/i.exec(trimmed);
  if (short) return { iid: Number(short[1]) };

  throw new CollectError(
    `Not an MR reference: "${target}". Use !<number>, MR <number>, <number> or a GitLab MR URL.`,
  );
}

/** First Jira-style key across the sources, in order, upper-cased. */
export function findTicketKey(...sources: string[]): string | null {
  for (const source of sources) {
    const match = /[A-Za-z][A-Za-z]*-[0-9]+/.exec(source);
    if (match) return match[0].toUpperCase();
  }
  return null;
}

/** `git@host:group/sample-app.git` → `sample-app` */
export function projectFromRemote(url: string): string {
  const last = url.trim().replace(/\/+$/, "").split(/[/:]/).pop() ?? "";
  return last.replace(/\.git$/, "");
}

/**
 * The report's project id: the MR's full GitLab path, `group/sub/repo` →
 * `group--sub--repo`, so same-named repositories of different groups (or
 * clients) never share a report directory or URL.
 */
export function projectFromMrUrl(webUrl: string): string | null {
  let path: string;
  try {
    path = new URL(webUrl).pathname;
  } catch {
    return null;
  }
  const m = /^\/(.+?)\/-\/merge_requests\/\d+/.exec(path);
  if (!m?.[1]) return null;
  const segments = m[1].split("/").filter((s) => s !== "" && s !== "." && s !== "..");
  return segments.length > 0 ? segments.join("--") : null;
}
