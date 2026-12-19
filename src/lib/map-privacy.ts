import { createHmac } from "node:crypto";

const CELL = 0.01; // degrees (~1.1 km lat)

/** 32-bit-ish fractions in [0,1) from an HMAC, one per axis. */
function fractions(id: string, secret: string): [number, number] {
  const h = createHmac("sha256", secret).update(id).digest();
  return [h.readUInt32BE(0) / 2 ** 32, h.readUInt32BE(4) / 2 ** 32];
}

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/**
 * Approximate a location: snap to a 0.01 x 0.01 degree grid cell, then place the point at a
 * deterministic pseudo-random spot inside that cell (keyed by HMAC(secret, id)). Stable across
 * requests, not reversible without the secret, and people sharing a cell do not stack.
 * Pure: pass the secret in. Only ever call server-side.
 */
export function approximateLocation(
  lat: number,
  lng: number,
  id: string,
  secret: string,
): { lat: number; lng: number } {
  const [fx, fy] = fractions(id, secret);
  // keep offsets off the cell edges so a point never lands exactly on the grid line
  const inset = (f: number) => 0.05 + f * 0.9;
  const baseLat = Math.floor(lat / CELL) * CELL;
  const baseLng = Math.floor(lng / CELL) * CELL;
  return {
    lat: round5(baseLat + inset(fx) * CELL),
    lng: round5(baseLng + inset(fy) * CELL),
  };
}
