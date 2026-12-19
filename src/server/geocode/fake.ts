import { createHash } from "node:crypto";
import type { Geocoder, GeoPoint } from "./types";

/** Deterministic coordinates near Atlanta, for tests (GEOCODER=fake). */
export function fakePoint(id: string): GeoPoint {
  const h = createHash("sha256").update("fake:" + id).digest();
  return {
    lat: 33.2 + (h.readUInt32BE(0) / 2 ** 32) * 1.0,
    lng: -84.9 + (h.readUInt32BE(4) / 2 ** 32) * 1.0,
  };
}

export const fakeGeocoder: Geocoder = {
  async geocodeBatch(rows) {
    return new Map(rows.map((r) => [r.id, fakePoint(r.id)]));
  },
};
