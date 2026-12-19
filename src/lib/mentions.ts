/** Mention token syntax: `@[Display Name](member-uuid)`, or `@[all](all)` for everyone who can see the thread. */
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
export const MENTION_ALL_ID = "all";
const MENTION_SOURCE = `@\\[([^\\]\\n]{1,100})\\]\\((${UUID}|${MENTION_ALL_ID})\\)`;

export type Mention = { id: string; name: string };

/** Build a token for insertion by the composer. */
export function mentionToken(name: string, id: string) {
  return `@[${name.replace(/[[\]()\n]/g, "").trim() || "member"}](${id})`;
}

/** The `@all` token the composer inserts (offered to officers only; the server ignores it from anyone else). */
export const MENTION_ALL_TOKEN = `@[all](${MENTION_ALL_ID})`;

/** Unique mentioned member ids (first-seen order) with the display name used. `@all` is not a member: see `mentionsAll`. */
export function parseMentions(body: string): Mention[] {
  const seen = new Map<string, Mention>();
  for (const m of body.matchAll(new RegExp(MENTION_SOURCE, "g"))) {
    const id = m[2].toLowerCase();
    if (id === MENTION_ALL_ID) continue;
    if (!seen.has(id)) seen.set(id, { id, name: m[1] });
  }
  return [...seen.values()];
}

/** Whether the body contains an `@all` token. */
export function mentionsAll(body: string): boolean {
  for (const m of body.matchAll(new RegExp(MENTION_SOURCE, "g"))) if (m[2].toLowerCase() === MENTION_ALL_ID) return true;
  return false;
}

/** Replace tokens with `@Name` (for emails and plain-text excerpts). */
export function stripMentions(body: string): string {
  return body.replace(new RegExp(MENTION_SOURCE, "g"), "@$1");
}

/** Rewrite tokens into markdown links with a `mention:` scheme for rendering. */
export function mentionsToMarkdownLinks(body: string): string {
  return body.replace(new RegExp(MENTION_SOURCE, "g"), (_m, name: string, id: string) => `[@${name}](mention:${id.toLowerCase()})`);
}
