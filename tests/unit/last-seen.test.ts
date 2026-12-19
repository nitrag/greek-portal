import { describe, expect, it } from "vitest";
import { LAST_SEEN_THROTTLE_MINUTES, shouldTouchLastSeen } from "@/lib/last-seen";

describe("shouldTouchLastSeen", () => {
  const now = new Date("2026-01-01T12:00:00Z");
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  it("touches when never seen", () => expect(shouldTouchLastSeen(null, now)).toBe(true));
  it("skips within the window", () => expect(shouldTouchLastSeen(ago(14), now)).toBe(false));
  it("touches after the window", () => expect(shouldTouchLastSeen(ago(16), now)).toBe(true));
  it("window is 15 minutes", () => expect(LAST_SEEN_THROTTLE_MINUTES).toBe(15));
});
