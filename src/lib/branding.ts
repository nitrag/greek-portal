/** Branding constants and pure helpers shared by browser and server. No imports besides zod: client-safe. */
import { z } from "zod";

export const BRANDING_SETTING_KEY = "branding";
export const DEFAULT_SITE_NAME = "Greek";
export const DEFAULT_PRIMARY = "#2F4B8A";
export const DEFAULT_ACCENT = "#C0392B";

export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
/** No SVG on purpose: it can carry scripts. */
export const LOGO_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
export type LogoContentType = keyof typeof LOGO_TYPES;

/** App icon: opaque PNGs the browser generates. "maskable" is a 512 with a safe-zone margin on the brand color; "48" is the favicon. */
export const ICON_SIZES = ["48", "180", "192", "512", "maskable"] as const;
export type IconSize = (typeof ICON_SIZES)[number];
export const ICON_MIN_PX = 512;
export const ICON_MAX_BYTES = 1536 * 1024;
export type BrandingIcon = { version: number; keys: Record<IconSize, string> };

export type Branding = {
  siteName: string;
  logoKey: string | null;
  logoVersion: number;
  primaryColor: string;
  accentColor: string;
  icon: BrandingIcon | null;
};

const hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color like #2F4B8A").transform((s) => s.toUpperCase());

/** What an officer can edit (the logo has its own upload flow). */
export const brandingInputSchema = z.object({
  siteName: z.string().trim().min(1, "Enter a site name").max(60, "Keep the site name to 60 characters or fewer"),
  primaryColor: hex,
  accentColor: hex,
});
export type BrandingInput = z.infer<typeof brandingInputSchema>;

export const defaultBranding = (): Branding => ({
  siteName: DEFAULT_SITE_NAME,
  logoKey: null,
  logoVersion: 0,
  primaryColor: DEFAULT_PRIMARY,
  accentColor: DEFAULT_ACCENT,
  icon: null,
});

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const LOGO_KEY_RE = new RegExp(`^branding/logo-${UUID}\\.(png|jpg|webp)$`);
export const isLogoKey = (key: string) => LOGO_KEY_RE.test(key);
export const logoKeyFor = (uuid: string, type: LogoContentType) => `branding/logo-${uuid}.${LOGO_TYPES[type]}`;
export function logoContentType(key: string): LogoContentType {
  return key.endsWith(".png") ? "image/png" : key.endsWith(".webp") ? "image/webp" : "image/jpeg";
}

const ICON_KEY_RE = new RegExp(`^branding/icon-(${UUID})-(48|180|192|512|maskable)\\.png$`);
export const iconKeyFor = (uuid: string, size: IconSize) => `branding/icon-${uuid}-${size}.png`;
/** The shared uuid when `key` is a well-formed icon key for `size`, else null. */
export function iconKeyUuid(key: string, size: IconSize): string | null {
  const m = ICON_KEY_RE.exec(key);
  return m && m[2] === size ? m[1] : null;
}

function parseIcon(raw: unknown): BrandingIcon | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as { version?: unknown; keys?: unknown };
  if (typeof o.version !== "number" || !Number.isFinite(o.version) || !o.keys || typeof o.keys !== "object") return null;
  const keys = o.keys as Record<string, unknown>;
  const out = {} as Record<IconSize, string>;
  let uuid: string | null = null;
  for (const size of ICON_SIZES) {
    const k = keys[size];
    const u = typeof k === "string" ? iconKeyUuid(k, size) : null;
    if (!u || (uuid && u !== uuid)) return null;
    uuid = u;
    out[size] = k as string;
  }
  return { version: o.version, keys: out };
}

/** Turn stored jsonb into complete branding. Invalid or missing pieces fall back to defaults. */
export function parseBranding(raw: unknown): Branding {
  const d = defaultBranding();
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const name = typeof o.siteName === "string" ? o.siteName.trim() : "";
  const primary = hex.safeParse(o.primaryColor);
  const accent = hex.safeParse(o.accentColor);
  return {
    siteName: name && name.length <= 60 ? name : d.siteName,
    logoKey: typeof o.logoKey === "string" && isLogoKey(o.logoKey) ? o.logoKey : null,
    logoVersion: typeof o.logoVersion === "number" && Number.isFinite(o.logoVersion) ? o.logoVersion : 0,
    primaryColor: primary.success ? primary.data : d.primaryColor,
    accentColor: accent.success ? accent.data : d.accentColor,
    icon: parseIcon(o.icon),
  };
}

/** `<img src>` for the public logo; `v` busts caches when it changes. */
export const logoSrc = (logoVersion: number) => `/api/branding/logo?v=${logoVersion}`;

/** Short stable hash (FNV-1a, base 36) used to version the generated fallback icon. */
function hash36(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

/** `?v=` value for icon URLs: the upload version, or a hash of what the generated letter icon depends on. */
export const iconVersion = (b: Pick<Branding, "icon" | "siteName" | "primaryColor">): string =>
  b.icon ? String(b.icon.version) : `g${hash36(`${b.siteName}|${b.primaryColor}`)}`;

/** Public URL of an icon size (uploaded or generated). */
export const iconSrc = (size: IconSize, version: string | number) => `/api/branding/icon/${size}?v=${version}`;

/** First letter of the site name for the generated icon (code-point aware). */
export const iconLetter = (siteName: string) => (Array.from(siteName.trim())[0] ?? "G").toUpperCase();

/** Web app manifest for the installable app. Icons are public, version-stamped URLs. */
export function buildManifest(b: Pick<Branding, "icon" | "siteName" | "primaryColor">) {
  const v = iconVersion(b);
  const shortName = b.siteName.length > 12 ? b.siteName.slice(0, 12).trimEnd() : b.siteName;
  return {
    id: "/",
    name: b.siteName,
    short_name: shortName,
    description: `Private member portal for ${b.siteName}.`,
    start_url: "/",
    scope: "/",
    display: "standalone" as const,
    background_color: "#FFFFFF",
    theme_color: b.primaryColor,
    icons: [
      { src: iconSrc("192", v), sizes: "192x192", type: "image/png", purpose: "any" as const },
      { src: iconSrc("512", v), sizes: "512x512", type: "image/png", purpose: "any" as const },
      { src: iconSrc("maskable", v), sizes: "512x512", type: "image/png", purpose: "maskable" as const },
    ],
  };
}

/** CSS variable declarations for the root layout. Derived shades are computed by the browser. */
export function brandingCss(b: Pick<Branding, "primaryColor" | "accentColor">): string {
  return `:root{--brand-primary:${b.primaryColor};--brand-accent:${b.accentColor};}`;
}
