import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { members } from "@/db/schema";
import { censusGeocoder } from "./census";
import { fakeGeocoder } from "./fake";
import { addressHash } from "./hash";
import type { Geocoder } from "./types";

export type { Geocoder } from "./types";
export { addressHash } from "./hash";

const US = new Set(["", "us", "usa", "u.s.", "u.s.a.", "united states", "united states of america"]);

export function getGeocoder(): Geocoder {
  return process.env.GEOCODER === "fake" ? fakeGeocoder : censusGeocoder;
}

/**
 * Geocode active members whose status is pending or whose address changed since last geocoding.
 * Failures (no match, non-US) are recorded as "failed" and not retried until the address changes.
 * Returns counts only.
 */
export async function runGeocoding(limit = 1000, geocoder: Geocoder = getGeocoder()) {
  const db = getDb();
  const rows = await db.select().from(members).where(eq(members.status, "active"));
  const todo = rows
    .filter((a) => a.street?.trim() && a.city?.trim())
    .map((a) => ({ a, hash: addressHash(a) }))
    .filter(({ a, hash }) => a.geocodeStatus === "pending" || a.addressHash !== hash)
    .slice(0, limit);

  const now = new Date();
  let ok = 0;
  let failed = 0;
  let skipped = 0;

  const usable = todo.filter(({ a }) => US.has((a.country ?? "").trim().toLowerCase()));
  const foreign = todo.filter((t) => !usable.includes(t));
  for (const { a, hash } of foreign) {
    await db.update(members).set({ lat: null, lng: null, geocodeStatus: "failed", geocodedAt: now, addressHash: hash }).where(eq(members.id, a.id));
    failed++;
  }

  const results = await geocoder.geocodeBatch(
    usable.map(({ a }) => ({
      id: a.id,
      street: a.street!.trim(),
      city: a.city!.trim(),
      state: (a.state ?? "").trim(),
      zip: (a.postalCode ?? "").trim(),
    })),
  );

  for (const { a, hash } of usable) {
    if (!results.has(a.id)) {
      skipped++; // request failed; retry next run
      continue;
    }
    const p = results.get(a.id) ?? null;
    await db
      .update(members)
      .set(
        p
          ? { lat: p.lat, lng: p.lng, geocodeStatus: "ok", geocodedAt: now, addressHash: hash }
          : { lat: null, lng: null, geocodeStatus: "failed", geocodedAt: now, addressHash: hash },
      )
      // only if the address did not change while we were geocoding
      .where(and(eq(members.id, a.id), eq(members.street, a.street!), eq(members.city, a.city!)));
    if (p) ok++;
    else failed++;
  }
  return { ok, failed, skipped };
}
