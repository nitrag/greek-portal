import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  process.env.S3_BUCKET = "test-bucket";
  process.env.S3_ACCESS_KEY_ID = "AKIATEST";
  process.env.S3_SECRET_ACCESS_KEY = "secret";
  process.env.S3_ENDPOINT = "";
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.S3_DAILY_URLS;
});

const OPTS = { contentType: "image/jpeg", contentDisposition: "inline" };
const q = (url: string, name: string) => new URL(url).searchParams.get(name);

describe("presignGetDaily", () => {
  it("is identical within a UTC day, changes across the boundary, and lives at least 24h", async () => {
    const { presignGetDaily, presignGet } = await import("@/server/storage");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-10T00:00:05Z"));
    const a = await presignGetDaily("gallery/x/thumb.jpg", OPTS);
    vi.setSystemTime(new Date("2026-03-10T23:59:55Z"));
    const b = await presignGetDaily("gallery/x/thumb.jpg", OPTS);
    expect(b).toBe(a);
    vi.setSystemTime(new Date("2026-03-11T00:00:05Z"));
    const c = await presignGetDaily("gallery/x/thumb.jpg", OPTS);
    expect(c).not.toBe(a);

    // issued at the very end of the day it is still valid for 24h+
    const signed = q(b, "X-Amz-Date")!; // 20260310T000000Z
    const start = Date.parse(`${signed.slice(0, 4)}-${signed.slice(4, 6)}-${signed.slice(6, 8)}T00:00:00Z`);
    const validUntil = start + Number(q(b, "X-Amz-Expires")) * 1000;
    expect(validUntil - new Date("2026-03-10T23:59:55Z").getTime()).toBeGreaterThanOrEqual(24 * 3600 * 1000);

    // the 5-minute URL is not stable
    vi.setSystemTime(new Date("2026-03-10T12:00:00Z"));
    const s1 = await presignGet("k", OPTS);
    vi.setSystemTime(new Date("2026-03-10T12:00:10Z"));
    expect(await presignGet("k", OPTS)).not.toBe(s1);
  });

  it("falls back to 5-minute URLs with S3_DAILY_URLS=false", async () => {
    const { presignGetDaily, dailyRedirectCacheControl } = await import("@/server/storage");
    process.env.S3_DAILY_URLS = "false";
    expect(q(await presignGetDaily("k", OPTS), "X-Amz-Expires")).toBe("300");
    expect(dailyRedirectCacheControl(240)).toBe("private, max-age=240");
  });

  it("caches the redirect until the end of the UTC day (min 60s)", async () => {
    const { dailyRedirectCacheControl } = await import("@/server/storage");
    expect(dailyRedirectCacheControl(240, new Date("2026-03-10T23:00:00Z"))).toBe("private, max-age=3600");
    expect(dailyRedirectCacheControl(240, new Date("2026-03-10T23:59:50Z"))).toBe("private, max-age=60");
  });
});
