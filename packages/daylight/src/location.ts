import { type Coordinates } from "./solar";
import { browserTimeZone, zoneOffset } from "./zoned";

export interface Place extends Coordinates {
  name: string;
  timeZone: string;
  /** Where the coordinates came from, so the interface can be honest about them. */
  source: "geolocation" | "time-zone" | "preset";
}

/**
 * Representative coordinates for common IANA zones. Being a city or two off is
 * harmless: across a zone, sunset moves by minutes, not hours.
 */
const ZONE_CENTRES: Record<string, [number, number]> = {
  "Europe/Prague": [50.08, 14.44],
  "Europe/Bratislava": [48.15, 17.11],
  "Europe/Vienna": [48.21, 16.37],
  "Europe/Berlin": [52.52, 13.4],
  "Europe/Warsaw": [52.23, 21.01],
  "Europe/Budapest": [47.5, 19.04],
  "Europe/Zurich": [47.38, 8.54],
  "Europe/Paris": [48.86, 2.35],
  "Europe/Amsterdam": [52.37, 4.9],
  "Europe/Brussels": [50.85, 4.35],
  "Europe/London": [51.51, -0.13],
  "Europe/Dublin": [53.35, -6.26],
  "Europe/Madrid": [40.42, -3.7],
  "Europe/Lisbon": [38.72, -9.14],
  "Europe/Rome": [41.9, 12.5],
  "Europe/Athens": [37.98, 23.73],
  "Europe/Stockholm": [59.33, 18.07],
  "Europe/Oslo": [59.91, 10.75],
  "Europe/Copenhagen": [55.68, 12.57],
  "Europe/Helsinki": [60.17, 24.94],
  "Europe/Kyiv": [50.45, 30.52],
  "Europe/Istanbul": [41.01, 28.98],
  "America/New_York": [40.71, -74.01],
  "America/Chicago": [41.88, -87.63],
  "America/Denver": [39.74, -104.99],
  "America/Los_Angeles": [34.05, -118.24],
  "America/Toronto": [43.65, -79.38],
  "America/Mexico_City": [19.43, -99.13],
  "America/Sao_Paulo": [-23.55, -46.63],
  "America/Argentina/Buenos_Aires": [-34.6, -58.38],
  "Asia/Dubai": [25.2, 55.27],
  "Asia/Kolkata": [28.61, 77.21],
  "Asia/Singapore": [1.35, 103.82],
  "Asia/Shanghai": [31.23, 121.47],
  "Asia/Tokyo": [35.68, 139.69],
  "Asia/Seoul": [37.57, 126.98],
  "Australia/Sydney": [-33.87, 151.21],
  "Pacific/Auckland": [-36.85, 174.76],
  "Africa/Johannesburg": [-26.2, 28.05],
  "Africa/Cairo": [30.04, 31.24],
};

/**
 * A best guess from the time zone alone, available instantly and without a
 * permission prompt. Unknown zones fall back to a longitude derived from the
 * standard UTC offset, at a mid-northern latitude.
 */
export function estimateFromTimeZone(timeZone = browserTimeZone()): Place {
  const known = ZONE_CENTRES[timeZone];
  const name = timeZone.split("/").pop()?.replaceAll("_", " ") ?? timeZone;
  if (known) {
    return {
      name,
      timeZone,
      latitude: known[0],
      longitude: known[1],
      source: "time-zone",
    };
  }
  // The smaller of the January and July offsets is the standard (non-DST) one.
  const year = new Date().getUTCFullYear();
  const standard = Math.min(
    zoneOffset(new Date(Date.UTC(year, 0, 1)), timeZone),
    zoneOffset(new Date(Date.UTC(year, 6, 1)), timeZone),
  );
  return {
    name,
    timeZone,
    latitude: 45,
    longitude: (standard / 3_600_000) * 15,
    source: "time-zone",
  };
}

/**
 * Asks the browser for the device position. Resolves to `null` rather than
 * rejecting when the person declines or the lookup fails, because the time-zone
 * estimate is always there to fall back on.
 */
export function requestGeolocation(timeout = 10_000): Promise<Place | null> {
  if (!("geolocation" in navigator)) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          name: "Your location",
          timeZone: browserTimeZone(),
          // Two decimals is about a kilometre: plenty for sunset, and it is
          // all that ever gets cached.
          latitude: Math.round(coords.latitude * 100) / 100,
          longitude: Math.round(coords.longitude * 100) / 100,
          source: "geolocation",
        }),
      () => resolve(null),
      { timeout, maximumAge: 6 * 3_600_000, enableHighAccuracy: false },
    );
  });
}
