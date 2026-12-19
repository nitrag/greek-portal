import Papa from "papaparse";
import type { Geocoder, GeoInput, GeoPoint } from "./types";

const ENDPOINT = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch";
const CHUNK = 1000;

/**
 * Parse the Census batch response CSV. Columns:
 * id, input address, "Match"|"No_Match"|"Tie", match type, matched address, "lon,lat", tigerId, side
 * (coordinates are longitude first).
 */
export function parseCensusResponse(csv: string): Map<string, GeoPoint | null> {
  const out = new Map<string, GeoPoint | null>();
  const parsed = Papa.parse<string[]>(csv, { skipEmptyLines: true });
  for (const r of parsed.data) {
    const id = r[0]?.trim();
    if (!id) continue;
    let point: GeoPoint | null = null;
    if (r[2]?.trim() === "Match" && r[5]) {
      const [lng, lat] = r[5].split(",").map((v) => Number(v.trim()));
      if (Number.isFinite(lat) && Number.isFinite(lng)) point = { lat, lng };
    }
    out.set(id, point);
  }
  return out;
}

export const censusGeocoder: Geocoder = {
  async geocodeBatch(rows) {
    const result = new Map<string, GeoPoint | null>();
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const csv = Papa.unparse(
        chunk.map((r: GeoInput) => [r.id, r.street, r.city, r.state, r.zip]),
        { newline: "\n" },
      );
      const form = new FormData();
      form.set("benchmark", "Public_AR_Current");
      form.set("addressFile", new Blob([csv], { type: "text/csv" }), "addresses.csv");
      try {
        const res = await fetch(ENDPOINT, { method: "POST", body: form, signal: AbortSignal.timeout(120_000) });
        if (res.ok) {
          for (const [k, v] of parseCensusResponse(await res.text())) result.set(k, v);
        }
      } catch {
        // network failure: leave the chunk unresolved; callers treat missing ids as "try again later"
      }
    }
    return result;
  },
};
