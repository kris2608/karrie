import { describe, expect, it } from "vitest";
import { listDateLabel } from "./listDate";

const now = new Date(2026, 11, 21, 10, 40).getTime();

describe("listDateLabel", () => {
  it("says vandaag and gisteren around midnight, not by 24-hour distance", () => {
    expect(listDateLabel(new Date(2026, 11, 21, 0, 5).getTime(), now)).toBe("vandaag");
    expect(listDateLabel(new Date(2026, 11, 20, 23, 55).getTime(), now)).toBe("gisteren");
  });

  it("uses a short day and month for older dates, and month plus year for other years", () => {
    expect(listDateLabel(new Date(2026, 11, 18, 9).getTime(), now)).toBe("18 dec");
    expect(listDateLabel(new Date(2026, 2, 3, 9).getTime(), now)).toBe("3 mrt");
    expect(listDateLabel(new Date(2025, 11, 30, 9).getTime(), now)).toBe("dec 2025");
  });

  it("falls back to nothing when the time is missing or invalid", () => {
    expect(listDateLabel(undefined, now)).toBe("");
    expect(listDateLabel(0, now)).toBe("");
    expect(listDateLabel(Number.NaN, now)).toBe("");
  });

  it("treats a time slightly in the future as vandaag", () => {
    expect(listDateLabel(now + 3_600_000, now)).toBe("vandaag");
  });
});
