import { describe, expect, it } from "vitest";
import { formatAccuracy, formatDistance, formatDuration } from "../lib/format";

describe("format utilities", () => {
  it("rounds meters below 1000 and converts >= 1000 m to km", () => {
    expect(formatDistance(0)).toBe("0 m");
    expect(formatDistance(42.6)).toBe("43 m");
    expect(formatDistance(999.4)).toBe("999 m");
    expect(formatDistance(1000)).toBe("1,0 km");
    expect(formatDistance(159164.076)).toBe("159,16 km");
  });

  it("formats GPS accuracy without excessive decimals", () => {
    expect(formatAccuracy(18.4321)).toBe("±18 m");
    expect(formatAccuracy(7481.2)).toBe("±7481 m");
  });

  it("formats worked and pause durations", () => {
    expect(formatDuration(0)).toBe("0h 00min");
    expect(formatDuration(3600 + 15 * 60)).toBe("1h 15min");
  });
});

