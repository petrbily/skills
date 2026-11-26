import { dayBounds, isoDateIn, startOfDay, zoneOffset } from "./zoned";

const HOUR = 3_600_000;

describe("zoned", () => {
  it("finds midnight in another zone", () => {
    expect(startOfDay("2026-09-29", "Europe/Prague").toISOString()).toBe(
      "2026-09-28T22:00:00.000Z",
    );
    expect(startOfDay("2026-09-29", "Australia/Sydney").toISOString()).toBe(
      "2026-09-28T14:00:00.000Z",
    );
  });

  it("measures DST days by the wall clock", () => {
    const [springFrom, springTo] = dayBounds("2026-03-29", "Europe/Prague");
    expect(springTo.getTime() - springFrom.getTime()).toBe(23 * HOUR);
    const [autumnFrom, autumnTo] = dayBounds("2026-10-25", "Europe/Prague");
    expect(autumnTo.getTime() - autumnFrom.getTime()).toBe(25 * HOUR);
  });

  it("reads offsets and local dates", () => {
    expect(zoneOffset(new Date("2026-07-01T12:00:00Z"), "Europe/Prague")).toBe(2 * HOUR);
    expect(isoDateIn(new Date("2026-09-28T23:30:00Z"), "Europe/Prague")).toBe(
      "2026-09-29",
    );
  });
});
