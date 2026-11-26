import type { Ac } from "../../src/report/schema";

const AC_HEADING =
  /^(acceptance criteria|acceptance criterion|acs?|akceptační kritéria|akceptacni kriteria)$/i;
/** A paragraph that is only bold text, e.g. `**Notes:**`, acts as a heading. */
const BOLD_HEADING = /^\s*(\*\*|__)[^*_]+(\*\*|__)\s*:?\s*$/;
const TOP_ITEM = /^([-*+]|\d+[.)])\s+(.*)$/;
const NESTED_ITEM = /^\s+([-*+]|\d+[.)])\s+(.*)$/;
const AC_PREFIX = /^AC\s*\d+\s*[:.)-]\s*/i;

function headingText(line: string): string {
  let s = line.trim().replace(/^#+\s*/, "");
  s = s.replace(/^[*_]+|[*_]+$/g, "").trim();
  s = s.replace(/:$/, "").trim();
  return s.replace(/^[*_]+|[*_]+$/g, "").trim();
}

/** Section labels that end the AC list rather than group items inside it. */
const TERMINATOR =
  /^(out of scope|not in scope|mimo rozsah|notes?|poznámk[ya]|technical|technické|design|figma|links?|odkazy|questions?|open questions|otázky|testing|testování|dependencies|závislosti|description|popis)\b/i;

const headingLevel = (line: string): number | null => {
  const m = /^\s*(#{1,6})\s/.exec(line);
  return m?.[1] ? m[1].length : null;
};

const isLabel = (line: string) => headingLevel(line) !== null || BOLD_HEADING.test(line);

/**
 * Finds the acceptance-criteria section of a ticket description by its heading
 * (English or Czech) and returns its items as AC1…ACn, in order. Inside the
 * section, a bold label or a deeper heading groups the items below it
 * ("Export: …"); a same-level heading or a label such as "Out of scope" ends it.
 */
export function extractAcs(markdown: string): Ac[] {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => AC_HEADING.test(headingText(line)));
  if (start === -1) return [];
  const acLevel = headingLevel(lines[start] ?? "");

  const items: string[] = [];
  const paragraphs: string[] = [];
  let label: string | null = null;
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") continue;
    if (isLabel(line)) {
      const text = headingText(line);
      const level = headingLevel(line);
      const sameOrHigher = level !== null && (acLevel === null || level <= acLevel);
      if (TERMINATOR.test(text) || sameOrHigher) break;
      label = text;
      continue;
    }

    const top = TOP_ITEM.exec(line);
    if (top) {
      items.push(label ? `${label}: ${top[2] ?? ""}` : (top[2] ?? ""));
      continue;
    }
    const nested = NESTED_ITEM.exec(line);
    if (nested && items.length > 0) {
      items[items.length - 1] += `; ${nested[2] ?? ""}`;
      continue;
    }
    if (/^\s/.test(line) && items.length > 0) {
      items[items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    if (items.length > 0) break;
    paragraphs.push(line.trim());
  }

  const texts = items.length > 0 ? items : paragraphs;
  return texts
    .map((text) => text.trim().replace(AC_PREFIX, "").trim())
    .filter(Boolean)
    .map((text, i) => ({ id: `AC${i + 1}`, text }));
}
