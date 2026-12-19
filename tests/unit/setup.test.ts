import { describe, expect, it, vi } from "vitest";
import { createSetupCheck, setupInputSchema, setupTokenOk } from "@/server/setup";

describe("setup check", () => {
  it("re-checks while setup is needed, then caches false forever", async () => {
    const probe = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(true).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const c = createSetupCheck(probe);
    expect(await c.needsSetup()).toBe(true);
    expect(await c.needsSetup()).toBe(true);
    expect(await c.needsSetup()).toBe(false);
    probe.mockResolvedValue(true); // would be wrong, but setup never reverts
    expect(await c.needsSetup()).toBe(false);
    expect(probe).toHaveBeenCalledTimes(3);
  });
  it("does not cache a probe failure", async () => {
    const probe = vi.fn<() => Promise<boolean>>().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce(true);
    const c = createSetupCheck(probe);
    await expect(c.needsSetup()).rejects.toThrow();
    expect(await c.needsSetup()).toBe(true);
  });
});

describe("setup token", () => {
  it("is not required when SETUP_TOKEN is unset", () => {
    expect(setupTokenOk("", undefined)).toBe(true);
    expect(setupTokenOk(null, "")).toBe(true);
  });
  it("must match exactly when set", () => {
    expect(setupTokenOk("secret", "secret")).toBe(true);
    expect(setupTokenOk(" secret ", "secret")).toBe(true);
    expect(setupTokenOk("secre", "secret")).toBe(false);
    expect(setupTokenOk("", "secret")).toBe(false);
    expect(setupTokenOk(null, "secret")).toBe(false);
  });
});

describe("setup input", () => {
  it("normalizes email and trims names", () => {
    const r = setupInputSchema.parse({ firstName: " Ada ", lastName: "Admin", email: " Ada@Example.COM " });
    expect(r).toMatchObject({ firstName: "Ada", email: "ada@example.com" });
  });
  it("rejects missing names, bad email and long site names", () => {
    expect(setupInputSchema.safeParse({ firstName: "", lastName: "A", email: "a@b.co" }).success).toBe(false);
    expect(setupInputSchema.safeParse({ firstName: "A", lastName: "A", email: "nope" }).success).toBe(false);
    expect(setupInputSchema.safeParse({ firstName: "A", lastName: "A", email: "a@b.co", siteName: "x".repeat(61) }).success).toBe(false);
  });
});
