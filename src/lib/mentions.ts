/** Mention token syntax: `@[Display Name](member-uuid)` */
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const MENTION_SOURCE = `@\\[([^\\]\\n]{1,100})\\]\\((${UUID})\\)`;

export type Mention = { id: string; name: string };

/** Build a token for insertion by the composer. */
export function mentionToken(name: string, id: string) {
  return `@[${name.replace(/[[\]()\n]/g, "").trim() || "member"}](${id})`;
}

/** Unique mentioned member ids (first-seen order) with the display name used. */
export function parseMentions(body: string): Mention[] {
  const seen = new Map<string, Mention>();
  for (const m of body.matchAll(new RegExp(MENTION_SOURCE, "g"))) {
    const id = m[2].toLowerCase();
    if (!seen.has(id)) seen.set(id, { id, name: m[1] });
  }
  return [...seen.values()];
}

/** Replace tokens with `@Name` (for emails and plain-text excerpts). */
export function stripMentions(body: string): string {
  return body.replace(new RegExp(MENTION_SOURCE, "g"), "@$1");
}

/** Rewrite tokens into markdown links with a `mention:` scheme for rendering. */
export function mentionsToMarkdownLinks(body: string): string {
  return body.replace(new RegExp(MENTION_SOURCE, "g"), (_m, name: string, id: string) => `[@${name}](mention:${id.toLowerCase()})`);
}
