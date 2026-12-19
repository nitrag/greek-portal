import { afterEach, describe, expect, it, vi } from "vitest";
import { captchaConfig, verifyCaptcha } from "@/server/captcha";
import { recaptchaConfig, recaptchaMinScore, verifyRecaptcha } from "@/server/recaptcha";

const env = (e: Record<string, string>) => e as NodeJS.ProcessEnv;
const rc = { RECAPTCHA_SECRET_KEY: "rsecret", RECAPTCHA_SITE_KEY: "rsite" };
const RC = env(rc);
const ts = { TURNSTILE_SECRET_KEY: "tsecret", TURNSTILE_SITE_KEY: "tsite" };

afterEach(() => vi.restoreAllMocks());
const reply = (body: unknown, status = 200) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));
const quiet = () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
};

describe("recaptchaConfig", () => {
  it("needs both keys", () => {
    quiet();
    expect(recaptchaConfig(env({}))).toBeNull();
    expect(recaptchaConfig(env({ RECAPTCHA_SECRET_KEY: "rsecret" }))).toBeNull();
    expect(recaptchaConfig(RC)).toEqual({ siteKey: "rsite" });
  });
  it("defaults to a lenient minimum score", () => {
    expect(recaptchaMinScore(env({}))).toBe(0.3);
    expect(recaptchaMinScore(env({ RECAPTCHA_MIN_SCORE: "0.7" }))).toBe(0.7);
    for (const bad of ["2", "-1", "abc"]) expect(recaptchaMinScore(env({ RECAPTCHA_MIN_SCORE: bad }))).toBe(0.3);
  });
});

describe("verifyRecaptcha", () => {
  it("passes a login token with a good score", async () => {
    const f = reply({ success: true, action: "login", score: 0.9 });
    expect(await verifyRecaptcha("tok", "1.2.3.4", RC)).toBe(true);
    expect(f.mock.calls[0]![0]).toBe("https://www.google.com/recaptcha/api/siteverify");
    expect(Object.fromEntries(f.mock.calls[0]![1]!.body as URLSearchParams)).toEqual({ secret: "rsecret", response: "tok", remoteip: "1.2.3.4" });
  });
  it("honors RECAPTCHA_MIN_SCORE", async () => {
    quiet();
    reply({ success: true, action: "login", score: 0.4 });
    expect(await verifyRecaptcha("tok", undefined, RC)).toBe(true);
    reply({ success: true, action: "login", score: 0.4 });
    expect(await verifyRecaptcha("tok", undefined, env({ ...rc, RECAPTCHA_MIN_SCORE: "0.5" }))).toBe(false);
  });
  it("fails closed", async () => {
    quiet();
    expect(await verifyRecaptcha(undefined, undefined, RC)).toBe(false);
    reply({ success: false, "error-codes": ["invalid-input-response"] });
    expect(await verifyRecaptcha("tok", undefined, RC)).toBe(false);
    reply({ success: true, action: "other", score: 0.9 });
    expect(await verifyRecaptcha("tok", undefined, RC)).toBe(false);
    reply({ success: true, action: "login" });
    expect(await verifyRecaptcha("tok", undefined, RC)).toBe(false);
    reply({}, 500);
    expect(await verifyRecaptcha("tok", undefined, RC)).toBe(false);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("down"));
    expect(await verifyRecaptcha("tok", undefined, RC)).toBe(false);
  });
});

describe("captcha provider choice", () => {
  it("is off with nothing configured and lets requests through", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    expect(captchaConfig(env({}))).toBeNull();
    expect(await verifyCaptcha(undefined, undefined, env({}))).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });
  it("uses reCAPTCHA alone", async () => {
    expect(captchaConfig(RC)).toEqual({ provider: "recaptcha", siteKey: "rsite" });
    const f = reply({ success: true, action: "login", score: 0.9 });
    expect(await verifyCaptcha("tok", undefined, RC)).toBe(true);
    expect(String(f.mock.calls[0]![0])).toContain("google.com");
  });
  it("prefers Turnstile when both are set", async () => {
    quiet();
    const both = env({ ...rc, ...ts });
    expect(captchaConfig(both)).toEqual({ provider: "turnstile", siteKey: "tsite", appearance: "interaction-only" });
    const f = reply({ success: true, action: "login" });
    expect(await verifyCaptcha("tok", undefined, both)).toBe(true);
    expect(String(f.mock.calls[0]![0])).toContain("challenges.cloudflare.com");
  });
});
