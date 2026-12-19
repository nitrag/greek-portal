/** Gallery tag rules shared by browser and server. No imports: client-safe. */
export const PRESET_TAGS = ["Event", "Chapter", "Philanthropy", "Leadership", "School", "Formal", "Game Day"] as const;
export const MAX_TAG_LENGTH = 30;
export const MAX_TAGS_PER_PHOTO = 10;

/**
 * Trim, collapse whitespace, drop control chars, commas and a leading #, cap length. Null when nothing is left.
 * Commas separate tags in the gallery URL (?tags=a,b) and in the tag picker, so a name can't contain one.
 */
export function normalizeTagName(raw: string): string | null {
  const s = raw
    .replace(/[\u0000-\u001f\u007f,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^#+\s*/, "")
    .slice(0, MAX_TAG_LENGTH)
    .trim();
  return s || null;
}

/** Case-insensitive identity of a tag. */
export const tagSlug = (name: string) => name.toLowerCase();

/** Normalised, case-insensitively unique list (first spelling wins), capped at MAX_TAGS_PER_PHOTO. */
export function normalizeTagList(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const n = normalizeTagName(String(r));
    if (!n || seen.has(tagSlug(n))) continue;
    seen.add(tagSlug(n));
    out.push(n);
    if (out.length >= MAX_TAGS_PER_PHOTO) break;
  }
  return out;
}
