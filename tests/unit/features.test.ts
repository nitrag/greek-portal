import { describe, expect, it } from "vitest";
import { defaultFeatureFlags, FEATURES, parseFeatureFlags } from "@/lib/features";

describe("feature flags", () => {
  it("defaults everything to enabled", () => {
    expect(defaultFeatureFlags()).toEqual({ map: true, gallery: true, calendar: true });
    expect(parseFeatureFlags(null)).toEqual(defaultFeatureFlags());
    expect(parseFeatureFlags("nope")).toEqual(defaultFeatureFlags());
    expect(parseFeatureFlags([])).toEqual(defaultFeatureFlags());
  });
  it("fills missing keys, honours false, ignores junk and unknown keys", () => {
    expect(parseFeatureFlags({ gallery: false })).toEqual({ map: true, gallery: false, calendar: true });
    expect(parseFeatureFlags({ map: "false", gallery: 0, extra: false })).toEqual({ map: true, gallery: true, calendar: true });
  });
  it("covers every registry entry", () => {
    expect(Object.keys(parseFeatureFlags({})).sort()).toEqual(FEATURES.map((f) => f.key).sort());
  });
});
