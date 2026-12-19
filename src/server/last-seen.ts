import { after } from "next/server";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { members } from "@/db/schema";
import { LAST_SEEN_THROTTLE_MINUTES, shouldTouchLastSeen } from "@/lib/last-seen";

async function touch(memberId: string) {
  try {
    // One conditional UPDATE; the DB re-checks the throttle so concurrent requests collapse to one write.
    await getDb()
      .update(members)
      .set({ lastSeenAt: sql`now()` })
      .where(
        and(
          eq(members.id, memberId),
          or(isNull(members.lastSeenAt), lt(members.lastSeenAt, sql`now() - ${`${LAST_SEEN_THROTTLE_MINUTES} minutes`}::interval`)),
        ),
      );
  } catch (e) {
    console.error("last_seen_at touch failed", e);
  }
}

/** Fire-and-forget (via after()) throttled "last visited" stamp for an authenticated member. */
export function touchLastSeen(member: { id: string; lastSeenAt: Date | null }) {
  if (!shouldTouchLastSeen(member.lastSeenAt)) return;
  try {
    after(() => touch(member.id));
  } catch {
    // outside a request scope: run without blocking the caller
    void touch(member.id);
  }
}
