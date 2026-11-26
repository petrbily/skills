import type { Block } from "../report/schema";

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** Only http(s) links are rendered as links; anything else stays text. */
export function safeHref(url: string | undefined): string | undefined {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

export const CHANGE_LABEL: Record<Block["change"], string> = {
  added: "Added",
  changed: "Changed",
  removed: "Removed",
  moved: "Moved",
};

export const GROUP_KIND_LABEL = {
  ac: "AC",
  feature: "Feature",
  carried: "Carried along",
  tests: "Tests",
  unexplained: "Unexplained",
} as const;

export const STATUS_LETTER = {
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
} as const;
