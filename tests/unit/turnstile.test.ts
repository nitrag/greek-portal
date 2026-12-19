import { afterEach, describe, expect, it, vi } from "vitest";
import { turnstileConfig, verifyTurnstile } from "@/server/turnstile";

const env = (e: Record<string, string>) => e as NodeJS.ProcessEnv;
const ON = env({ TURNSTILE_SECRET_KEY: "secret", TURNSTILE_SITE_KEY: "site" });

describe("turnstileConfig", () => {
  it("is off without the secret", () => {
    expect(turnstileConfig(env({}))).toBeNull();
    expect(turnstileConfig(env({ TURNSTILE_SECRET_KEY: " ", TURNSTILE_SITE_KEY: "site" }))).toBeNull();
  });
  it("is off without the site key", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(turnstileConfig(env({ TURNSTILE_SECRET_KEY: "secret" }))).toBeNull();
  });
  it("defaults to the least intrusive appearance", () => {
    expect(turnstileConfig(ON)).toEqual({ siteKey: "site", appearance: "interaction-only" });
    expect(turnstileConfig(env({ ...ON, TURNSTILE_APPEARANCE: "bogus" }))?.appearance).toBe("interaction-only");
  });
  it("takes a configured appearance", () => {
    expect(turnstileConfig(env({ ...ON, TURNSTILE_APPEARANCE: "Always" }))?.appearance).toBe("always");
    expect(turnstileConfig(env({ ...ON, TURNSTILE_APPEARANCE: "execute" }))?.appearance).toBe("execute");
  });
});

describe("verifyTurnstile", () => {
  afterEach(() => vi.restoreAllMocks());
  const reply = (body: unknown, status = 200) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it("sends the secret, token and ip to siteverify", async () => {
    const f = reply({ success: true, action: "login" });
    expect(await verifyTurnstile("tok", "1.2.3.4", ON)).toBe(true);
    const body = f.mock.calls[0]![1]!.body as URLSearchParams;
    expect(Object.fromEntries(body)).toEqual({ secret: "secret", response: "tok", remoteip: "1.2.3.4" });
  });
  it("fails closed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await verifyTurnstile(undefined, "1.2.3.4", ON)).toBe(false);
    reply({ success: false, "error-codes": ["invalid-input-response"] });
    expect(await verifyTurnstile("tok", undefined, ON)).toBe(false);
    reply({ success: true, action: "other" });
    expect(await verifyTurnstile("tok", undefined, ON)).toBe(false);
    reply({}, 500);
    expect(await verifyTurnstile("tok", undefined, ON)).toBe(false);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("down"));
    expect(await verifyTurnstile("tok", undefined, ON)).toBe(false);
  });
});
