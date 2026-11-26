import { crossings, nextCrossing, sunAltitude } from "./solar";
import { themeAt } from "./theme";
import { dayBounds } from "./zoned";

const PRAGUE = { latitude: 50.08, longitude: 14.44 };
const TROMSO = { latitude: 69.65, longitude: 18.96 };
const QUITO = { latitude: -0.18, longitude: -78.47 };

const MINUTE = 60_000;

function expectNear(actual: Date | undefined, expectedIso: string, minutes = 4) {
  expect(actual).toBeDefined();
  const delta = Math.abs((actual?.getTime() ?? 0) - Date.parse(expectedIso));
  expect(delta).toBeLessThanOrEqual(minutes * MINUTE);
}

describe("crossings", () => {
  // Reference times from published almanacs for Prague, rounded to the minute.
  it("finds Prague's summer solstice sunrise and sunset", () => {
    const [from, to] = dayBounds("2026-06-21", "Europe/Prague");
    const [rise, set, ...rest] = crossings(from, to, PRAGUE);
    expect(rest).toHaveLength(0);
    expect(rise?.kind).toBe("rise");
    expect(set?.kind).toBe("set");
    expectNear(rise?.at, "2026-06-21T04:52:00+02:00");
    expectNear(set?.at, "2026-06-21T21:15:00+02:00");
  });

  it("finds Prague's winter solstice sunrise and sunset", () => {
    const [from, to] = dayBounds("2026-12-21", "Europe/Prague");
    const [rise, set] = crossings(from, to, PRAGUE);
    expectNear(rise?.at, "2026-12-21T07:59:00+01:00");
    expectNear(set?.at, "2026-12-21T16:02:00+01:00");
  });

  it("gives the equator a little over twelve hours of daylight at the equinox", () => {
    const [from, to] = dayBounds("2026-03-20", "America/Guayaquil");
    const [rise, set] = crossings(from, to, QUITO);
    const length = (set?.at.getTime() ?? 0) - (rise?.at.getTime() ?? 0);
    expect(length / MINUTE).toBeGreaterThan(12 * 60);
    expect(length / MINUTE).toBeLessThan(12 * 60 + 12);
  });

  it("reports no crossings during polar night and polar day", () => {
    const [winterFrom, winterTo] = dayBounds("2026-12-21", "Europe/Oslo");
    expect(crossings(winterFrom, winterTo, TROMSO)).toEqual([]);
    expect(themeAt(new Date("2026-12-21T12:00:00+01:00"), TROMSO)).toBe("dark");

    const [summerFrom, summerTo] = dayBounds("2026-06-21", "Europe/Oslo");
    expect(crossings(summerFrom, summerTo, TROMSO)).toEqual([]);
    expect(themeAt(new Date("2026-06-21T00:00:00+02:00"), TROMSO)).toBe("light");
  });
});

describe("nextCrossing", () => {
  it("points from an evening to the next morning's sunrise", () => {
    const next = nextCrossing(new Date("2026-12-21T20:00:00+01:00"), PRAGUE);
    expect(next?.kind).toBe("rise");
    expectNear(next?.at, "2026-12-22T07:59:00+01:00");
  });

  it("returns null when the sun will not rise within the window", () => {
    expect(nextCrossing(new Date("2026-12-21T12:00:00+01:00"), TROMSO)).toBeNull();
  });
});

describe("themeAt", () => {
  it("is light at noon and dark at midnight in Prague", () => {
    expect(themeAt(new Date("2026-09-29T12:00:00+02:00"), PRAGUE)).toBe("light");
    expect(themeAt(new Date("2026-09-29T00:00:00+02:00"), PRAGUE)).toBe("dark");
  });

  it("honours a custom threshold such as the end of civil twilight", () => {
    // Thirty minutes after sunset the sun is below the horizon but above -6°.
    const dusk = new Date("2026-12-21T16:32:00+01:00");
    expect(sunAltitude(dusk, PRAGUE)).toBeGreaterThan(-6);
    expect(themeAt(dusk, PRAGUE)).toBe("dark");
    expect(themeAt(dusk, PRAGUE, -6)).toBe("light");
  });
});
