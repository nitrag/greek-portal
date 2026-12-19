/** Minimum gap between "last visited" writes for one member. */
export const LAST_SEEN_THROTTLE_MINUTES = 15;

/** True when last_seen_at is missing or older than the throttle window. */
export function shouldTouchLastSeen(lastSeenAt: Date | null | undefined, now: Date = new Date()): boolean {
  if (!lastSeenAt) return true;
  return now.getTime() - lastSeenAt.getTime() >= LAST_SEEN_THROTTLE_MINUTES * 60_000;
}
