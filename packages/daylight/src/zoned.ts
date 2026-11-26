/**
 * Just enough time-zone arithmetic to talk about "a day in Sydney" from a
 * browser in Prague, using nothing but Intl.
 */

const partsCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partsCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    partsCache.set(timeZone, formatter);
  }
  return formatter;
}

/** How far `timeZone` is ahead of UTC at `instant`, in milliseconds. */
export function zoneOffset(instant: Date, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const { type, value } of partsFormatter(timeZone).formatToParts(instant)) {
    parts[type] = Number(value);
  }
  const asUtc = Date.UTC(
    parts.year ?? 1970,
    (parts.month ?? 1) - 1,
    parts.day ?? 1,
    parts.hour ?? 0,
    parts.minute ?? 0,
    parts.second ?? 0,
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** A calendar date, as `<input type="date">` spells it: `2026-09-29`. */
export type IsoDate = string;

/** The instant `timeZone` reaches midnight at the start of `date`. */
export function startOfDay(date: IsoDate, timeZone: string): Date {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const wallClock = Date.UTC(y, m - 1, d);
  // Two passes settle the offset even when the guess lands across a DST change.
  let guess = wallClock - zoneOffset(new Date(wallClock), timeZone);
  guess = wallClock - zoneOffset(new Date(guess), timeZone);
  return new Date(guess);
}

/** The local day in `timeZone` that contains `date`, as `[start, end)`. */
export function dayBounds(date: IsoDate, timeZone: string): [Date, Date] {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  // Not start + 24 h: DST days are 23 or 25 hours long.
  return [startOfDay(date, timeZone), startOfDay(next, timeZone)];
}

/** The calendar date `instant` falls on in `timeZone`. */
export function isoDateIn(instant: Date, timeZone: string): IsoDate {
  return new Date(instant.getTime() + zoneOffset(instant, timeZone))
    .toISOString()
    .slice(0, 10);
}

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
