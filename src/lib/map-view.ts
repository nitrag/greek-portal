/** Map configuration shared by the server page and the client map. No imports: client-safe. */
export const DEFAULT_MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
/** [lng, lat] of the default view: roughly the center of the continental US. */
export const DEFAULT_MAP_CENTER: [number, number] = [-108.89393, 38.140207];
export const DEFAULT_MAP_ZOOM = 4;

/** `NEXT_PUBLIC_MAP_CENTER` is "lat,lng" (as copied from a map app). Returns MapLibre's [lng, lat]. */
export function parseMapCenter(raw: string | undefined): [number, number] {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(raw ?? "");
  if (!m) return DEFAULT_MAP_CENTER;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lng, lat] : DEFAULT_MAP_CENTER;
}

export function parseMapZoom(raw: string | undefined): number {
  const z = raw?.trim() ? Number(raw) : NaN;
  return Number.isFinite(z) && z >= 0 && z <= 20 ? z : DEFAULT_MAP_ZOOM;
}

export function mapViewFromEnv(env: Record<string, string | undefined> = process.env) {
  return {
    styleUrl: env.NEXT_PUBLIC_MAP_STYLE_URL?.trim() || DEFAULT_MAP_STYLE_URL,
    center: parseMapCenter(env.NEXT_PUBLIC_MAP_CENTER),
    zoom: parseMapZoom(env.NEXT_PUBLIC_MAP_ZOOM),
  };
}
