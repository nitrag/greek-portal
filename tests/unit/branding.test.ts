import { describe, expect, it } from "vitest";
import { brandingCss, brandingInputSchema, buildManifest, defaultBranding, iconKeyFor, iconVersion, isLogoKey, logoKeyFor, parseBranding, type BrandingIcon } from "@/lib/branding";
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, parseMapCenter, parseMapZoom } from "@/lib/map-view";

describe("branding", () => {
  it("defaults", () => {
    expect(defaultBranding()).toEqual({ siteName: "Greek", logoKey: null, logoVersion: 0, primaryColor: "#2F4B8A", accentColor: "#C0392B", icon: null });
    expect(parseBranding(null)).toEqual(defaultBranding());
    expect(parseBranding("nope")).toEqual(defaultBranding());
  });
  it("keeps valid stored values and repairs invalid ones", () => {
    const logoKey = logoKeyFor("11111111-1111-1111-1111-111111111111", "image/png");
    expect(parseBranding({ siteName: " Alpha Beta ", logoKey, logoVersion: 5, primaryColor: "#112233", accentColor: "#aabbcc" })).toEqual({
      siteName: "Alpha Beta", logoKey, logoVersion: 5, primaryColor: "#112233", accentColor: "#AABBCC", icon: null,
    });
    expect(parseBranding({ siteName: "x".repeat(61), logoKey: "../etc/passwd", primaryColor: "red", accentColor: "#12" })).toEqual(defaultBranding());
  });
  it("validates input", () => {
    expect(brandingInputSchema.parse({ siteName: "  Alpha  ", primaryColor: "#abcdef", accentColor: "#000000" })).toEqual({ siteName: "Alpha", primaryColor: "#ABCDEF", accentColor: "#000000" });
    for (const bad of [
      { siteName: "", primaryColor: "#abcdef", accentColor: "#000000" },
      { siteName: "x".repeat(61), primaryColor: "#abcdef", accentColor: "#000000" },
      { siteName: "ok", primaryColor: "abcdef", accentColor: "#000000" },
      { siteName: "ok", primaryColor: "#abcdef", accentColor: "red; } body { display:none" },
    ]) expect(brandingInputSchema.safeParse(bad).success).toBe(false);
  });
  it("only accepts logo keys under branding/ with an image extension", () => {
    expect(isLogoKey("branding/logo-11111111-1111-1111-1111-111111111111.webp")).toBe(true);
    expect(isLogoKey("branding/logo-11111111-1111-1111-1111-111111111111.svg")).toBe(false);
    expect(isLogoKey("avatars/x/11111111-1111-1111-1111-111111111111.jpg")).toBe(false);
  });
  it("emits css variables", () => {
    expect(brandingCss(defaultBranding())).toBe(":root{--brand-primary:#2F4B8A;--brand-accent:#C0392B;}");
  });
});

describe("map view config", () => {
  it("parses lat,lng into [lng, lat] and falls back to defaults", () => {
    expect(parseMapCenter("38.14, -108.89")).toEqual([-108.89, 38.14]);
    expect(parseMapCenter(undefined)).toEqual(DEFAULT_MAP_CENTER);
    expect(parseMapCenter("200,5")).toEqual(DEFAULT_MAP_CENTER);
    expect(parseMapZoom("6.5")).toBe(6.5);
    expect(parseMapZoom("abc")).toBe(DEFAULT_MAP_ZOOM);
  });
});

describe("app icon and manifest", () => {
  const U = "11111111-1111-1111-1111-111111111111";
  const icon: BrandingIcon = { version: 42, keys: { "48": iconKeyFor(U, "48"), "180": iconKeyFor(U, "180"), "192": iconKeyFor(U, "192"), "512": iconKeyFor(U, "512"), maskable: iconKeyFor(U, "maskable") } };

  it("keeps a complete icon set and drops partial or foreign ones", () => {
    expect(parseBranding({ icon }).icon).toEqual(icon);
    expect(parseBranding({ icon: { ...icon, keys: { ...icon.keys, "192": iconKeyFor("22222222-2222-2222-2222-222222222222", "192") } } }).icon).toBeNull();
    expect(parseBranding({ icon: { ...icon, keys: { ...icon.keys, "512": "../x.png" } } }).icon).toBeNull();
    expect(parseBranding({ icon: { version: 1 } }).icon).toBeNull();
  });

  it("versions generated icons by what they depend on", () => {
    const a = iconVersion({ icon: null, siteName: "Alpha", primaryColor: "#112233" });
    expect(a).toBe(iconVersion({ icon: null, siteName: "Alpha", primaryColor: "#112233" }));
    expect(a).not.toBe(iconVersion({ icon: null, siteName: "Beta", primaryColor: "#112233" }));
    expect(iconVersion({ icon, siteName: "Alpha", primaryColor: "#112233" })).toBe("42");
  });

  it("builds an installable manifest with version-stamped icons", () => {
    const m = buildManifest({ icon, siteName: "Example Alumni Club", primaryColor: "#112233" });
    expect(m).toMatchObject({ id: "/", name: "Example Alumni Club", short_name: "Example Alum", start_url: "/", scope: "/", display: "standalone", background_color: "#FFFFFF", theme_color: "#112233" });
    expect(m.icons).toEqual([
      { src: "/api/branding/icon/192?v=42", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/api/branding/icon/512?v=42", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/api/branding/icon/maskable?v=42", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ]);
  });
});
