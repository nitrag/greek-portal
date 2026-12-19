import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const after = vi.fn();
vi.mock("next/server", () => ({ after: (cb: () => unknown) => after(cb) }));

// Minimal DB fake: inserts succeed; the drain transaction sees an empty queue.
const transaction = vi.fn(async (fn: (tx: unknown) => Promise<void>) => {
  const chain = { from: () => chain, where: () => chain, orderBy: () => chain, limit: () => chain, for: async () => [] };
  await fn({ select: () => chain });
});
vi.mock("@/db", () => ({
  getDb: () => ({ insert: () => ({ values: async () => undefined }), transaction }),
}));

const { drainMode, enqueueEmail, enqueueEmails } = await import("@/server/email");

const mail = { to: "A@x.test", subject: "s", html: "<p>h</p>", text: "h" };

describe("email drain mode", () => {
  beforeEach(() => {
    after.mockReset();
    transaction.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("drains inline outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("EAGER_DRAIN_EMAIL", "");
    expect(drainMode()).toBe("inline");
  });

  it("leaves the queue for the cron in production by default", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EAGER_DRAIN_EMAIL", "");
    expect(drainMode()).toBe("none");
    await enqueueEmails([mail, mail]);
    expect(after).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("drains after the response in production with EAGER_DRAIN_EMAIL=true", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EAGER_DRAIN_EMAIL", "true");
    expect(drainMode()).toBe("after");
    await enqueueEmails([mail]);
    expect(after).toHaveBeenCalledTimes(1);
    expect(transaction).not.toHaveBeenCalled();
    await after.mock.calls[0][0]();
    expect(transaction).toHaveBeenCalled();
  });

  it("falls back to an inline drain outside a request scope", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EAGER_DRAIN_EMAIL", "true");
    after.mockImplementation(() => {
      throw new Error("`after` was called outside a request scope");
    });
    await enqueueEmail(mail);
    expect(transaction).toHaveBeenCalled();
  });

  it("honors an explicit drainNow", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EAGER_DRAIN_EMAIL", "true");
    expect(drainMode({ drainNow: true })).toBe("inline");
    expect(drainMode({ drainNow: false })).toBe("none");
    await enqueueEmail(mail, { drainNow: true });
    expect(after).not.toHaveBeenCalled();
    expect(transaction).toHaveBeenCalled();
  });
});
