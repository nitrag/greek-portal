import { and, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { members, memberEmails } from "@/db/schema";
import { approximateLocation } from "@/lib/map-privacy";

export type MapPin = {
  id: string;
  name: string;
  classYear: number | null;
  city: string | null;
  state: string | null;
  lat: number; // approximate
  lng: number; // approximate
  photoVersion: number | null;
  email?: string;
};

function jitterSecret(): string {
  const s = process.env.MAP_JITTER_SECRET || process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("Set MAP_JITTER_SECRET or BETTER_AUTH_SECRET");
  return s;
}

/**
 * Pins for the member map. Exact coordinates never leave this function: everyone (officers
 * included) gets the snapped + jittered ~1 km location. The map is not an admin tool.
 */
export async function mapPins(caller: { memberId: string }): Promise<MapPin[]> {
  void caller; // same data for every caller; kept so the signature can gain per-caller rules
  const db = getDb();
  const rows = await db
    .select()
    .from(members)
    .where(
      and(
        eq(members.status, "active"),
        eq(members.showOnMap, true),
        eq(members.geocodeStatus, "ok"),
        isNotNull(members.lat),
        isNotNull(members.lng),
      ),
    );
  const emailRows = await db.select().from(memberEmails);
  const emails = new Map<string, { email: string; isPrimary: boolean; kind: string }>();
  for (const e of emailRows) {
    const cur = emails.get(e.memberId);
    const better = !cur || (e.isPrimary && !cur.isPrimary) || (e.isPrimary === cur.isPrimary && e.kind === "personal" && cur.kind !== "personal");
    if (better) emails.set(e.memberId, e);
  }
  const secret = jitterSecret();
  return rows.map((a) => {
    const p = approximateLocation(a.lat!, a.lng!, a.id, secret);
    return {
      id: a.id,
      name: `${a.preferredName?.trim() || a.firstName} ${a.lastName}`,
      classYear: a.joinedOn ? Number(a.joinedOn.slice(0, 4)) : null,
      city: a.city,
      state: a.state,
      photoVersion: a.photoKey && a.photoUpdatedAt ? a.photoUpdatedAt.getTime() : null,
      lat: p.lat,
      lng: p.lng,
      ...(a.showEmail && emails.get(a.id) ? { email: emails.get(a.id)!.email } : {}),
    };
  });
}
