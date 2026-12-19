import { describe, expect, it } from "vitest";
import { approximateLocation } from "@/lib/map-privacy";
import { parseCensusResponse } from "@/server/geocode/census";
import { addressHash } from "@/server/geocode/hash";

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos((a.lat * Math.PI) / 180));

describe("map privacy", () => {
  const exact = { lat: 33.77491, lng: -84.39632 };
  it("is stable, close, and never the exact point", () => {
    const a = approximateLocation(exact.lat, exact.lng, "person-1", "secret");
    expect(approximateLocation(exact.lat, exact.lng, "person-1", "secret")).toEqual(a);
    expect(km(a, exact)).toBeLessThan(1.5);
    expect(a).not.toEqual(exact);
    expect(approximateLocation(exact.lat, exact.lng, "person-1", "other-secret")).not.toEqual(a);
  });
  it("separates different people in the same cell", () => {
    const a = approximateLocation(exact.lat, exact.lng, "person-1", "secret");
    const b = approximateLocation(exact.lat + 0.0003, exact.lng, "person-2", "secret");
    expect(a).not.toEqual(b);
  });
  it("rounds to 5 decimals", () => {
    const a = approximateLocation(exact.lat, exact.lng, "person-1", "secret");
    expect(String(a.lat).split(".")[1].length).toBeLessThanOrEqual(5);
  });
});

describe("census response", () => {
  const csv = [
    '"a1","1 Peachtree St, Atlanta, GA, 30303","Match","Exact","1 PEACHTREE ST, ATLANTA, GA, 30303","-84.38798,33.75490","123","L"',
    '"a2","999 Nowhere, Foo, GA, 00000","No_Match"',
    '"a3","5 Elm, Bar, GA, 30000","Tie"',
  ].join("\n");
  it("reads lon,lat order and flags non-matches", () => {
    const m = parseCensusResponse(csv);
    expect(m.get("a1")).toEqual({ lat: 33.7549, lng: -84.38798 });
    expect(m.get("a2")).toBeNull();
    expect(m.get("a3")).toBeNull();
  });
  it("hashes addresses ignoring case and spacing", () => {
    expect(addressHash({ street: " 1  Main St", city: "Atlanta", state: "ga", postalCode: "30303" })).toBe(
      addressHash({ street: "1 main st", city: "ATLANTA", state: "GA", postalCode: "30303" }),
    );
  });
});
