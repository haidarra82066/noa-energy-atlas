import { describe, expect, it } from "vitest";
import { isNewPublication } from "../src/data/recency";

const now = Date.parse("2026-12-16T20:24:55Z");

describe("Atlas New badge", () => {
  it("appears from publication through the following seven days", () => {
    expect(isNewPublication("2026-12-16T20:24:55Z", now)).toBe(true);
    expect(isNewPublication("2026-12-09T20:24:56Z", now)).toBe(true);
  });

  it("expires even when the item is still the latest entry", () => {
    expect(isNewPublication("2026-12-09T20:24:55Z", now)).toBe(false);
    expect(isNewPublication("2026-12-01T10:00:00Z", now)).toBe(false);
  });

  it("does not label undocumented, invalid, or future publication dates", () => {
    expect(isNewPublication(undefined, now)).toBe(false);
    expect(isNewPublication("unknown", now)).toBe(false);
    expect(isNewPublication("2026-12-17T00:00:00Z", now)).toBe(false);
  });
});
