/** Avatar constants and helpers shared by browser and server. No imports: client-safe. */
export const AVATAR_SIZE_PX = 512;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_JPEG_QUALITY = 0.85;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export const avatarKeyPrefix = (memberId: string) => `avatars/${memberId.toLowerCase()}/`;

export function isAvatarKeyFor(memberId: string, key: string): boolean {
  return new RegExp(`^avatars/${memberId.toLowerCase()}/${UUID}\\.jpg$`).test(key) && new RegExp(`^${UUID}$`).test(memberId);
}

/** `<img src>` for an avatar; `v` busts caches when the photo changes. */
export const avatarSrc = (memberId: string, photoVersion: number) => `/api/avatars/${memberId}?v=${photoVersion}`;

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = [...parts[0]][0] ?? "";
  const last = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? "") : "";
  return (first + last).toUpperCase();
}
