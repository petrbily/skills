/**
 * Sun position and horizon crossings.
 *
 * The position formulas are the low-precision ones from Astronomy Answers
 * (https://aa.quae.nl/en/reken/zonpositie.html), the same set suncalc uses.
 * They are good to roughly a minute for sunrise and sunset, which is far more
 * than a theme switch needs.
 *
 * Sunrise and sunset are not solved in closed form. Instead the altitude is
 * sampled and every crossing of the threshold is refined by bisection. That
 * one mechanism covers ordinary days, polar day, polar night and any custom
 * threshold (civil twilight, say) without special cases.
 */

export interface Coordinates {
  latitude: number;
  longitude: number;
}

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2_440_588;
const J2000 = 2_451_545;
const OBLIQUITY = RAD * 23.4397;

/**
 * Altitude of the sun's centre at the moment of sunrise and sunset. Refraction
 * lifts the image by about 34′ and the disc's radius adds 16′.
 */
export const HORIZON = -0.833;

function daysSinceJ2000(date: Date): number {
  return date.getTime() / DAY_MS - 0.5 + J1970 - J2000;
}

/** Sun altitude above the horizon, in degrees. Negative means below. */
export function sunAltitude(date: Date, { latitude, longitude }: Coordinates): number {
  const d = daysSinceJ2000(date);
  const meanAnomaly = RAD * (357.5291 + 0.98560028 * d);
  const center =
    RAD *
    (1.9148 * Math.sin(meanAnomaly) +
      0.02 * Math.sin(2 * meanAnomaly) +
      0.0003 * Math.sin(3 * meanAnomaly));
  const eclipticLongitude = meanAnomaly + center + RAD * 102.9372 + Math.PI;

  const declination = Math.asin(Math.sin(OBLIQUITY) * Math.sin(eclipticLongitude));
  const rightAscension = Math.atan2(
    Math.sin(eclipticLongitude) * Math.cos(OBLIQUITY),
    Math.cos(eclipticLongitude),
  );

  const siderealTime = RAD * (280.16 + 360.9856235 * d) + RAD * longitude;
  const hourAngle = siderealTime - rightAscension;
  const phi = RAD * latitude;

  const altitude = Math.asin(
    Math.sin(phi) * Math.sin(declination) +
      Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle),
  );
  return altitude / RAD;
}

export interface Crossing {
  at: Date;
  /** `rise` when the sun climbs above the threshold, `set` when it sinks below. */
  kind: "rise" | "set";
}

const SAMPLE_MS = 5 * 60_000;

/**
 * Every time in `[from, to)` at which the sun crosses `threshold` degrees.
 *
 * Sampling every five minutes can miss a sun that only grazes the threshold
 * for less than that, which happens for a few days a year near the polar
 * circles. For a theme that is an acceptable blind spot.
 */
export function crossings(
  from: Date,
  to: Date,
  where: Coordinates,
  threshold = HORIZON,
): Crossing[] {
  const found: Crossing[] = [];
  let t0 = from.getTime();
  let above0 = sunAltitude(from, where) >= threshold;

  while (t0 < to.getTime()) {
    const t1 = Math.min(t0 + SAMPLE_MS, to.getTime());
    const above1 = sunAltitude(new Date(t1), where) >= threshold;
    if (above1 !== above0) {
      found.push({
        at: bisect(t0, t1, where, threshold, above0),
        kind: above1 ? "rise" : "set",
      });
    }
    t0 = t1;
    above0 = above1;
  }
  return found;
}

function bisect(
  lo: number,
  hi: number,
  where: Coordinates,
  threshold: number,
  aboveAtLo: boolean,
): Date {
  while (hi - lo > 1000) {
    const mid = (lo + hi) / 2;
    if (sunAltitude(new Date(mid), where) >= threshold === aboveAtLo) lo = mid;
    else hi = mid;
  }
  return new Date(Math.round((lo + hi) / 2));
}

/** The first crossing after `from`, looking at most `horizonDays` ahead. */
export function nextCrossing(
  from: Date,
  where: Coordinates,
  threshold = HORIZON,
  horizonDays = 2,
): Crossing | null {
  const to = new Date(from.getTime() + horizonDays * DAY_MS);
  return crossings(from, to, where, threshold)[0] ?? null;
}
