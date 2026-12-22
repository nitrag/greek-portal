import { describe, expect, it } from "vitest";
import { mentionToken, mentionsToMarkdownLinks, parseMentions, stripMentions } from "@/lib/mentions";
import { canSeePost, canSeeThread } from "@/server/discussion/visibility";
import { channelCreateSchema, channelEditSchema, channelSlug } from "@/lib/channels";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("mentions", () => {
  it("parses unique tokens and ignores malformed ones", () => {
    const body = `hi @[Ann Lee](${A}) and @[Bo](${B}) again @[Ann Lee](${A}) @[Bad](not-a-uuid) @plain`;
    expect(parseMentions(body)).toEqual([
      { id: A, name: "Ann Lee" },
      { id: B, name: "Bo" },
    ]);
  });
  it("round-trips tokens, strips and links them", () => {
    const t = mentionToken("Ann [x] Lee", A);
    expect(t).toBe(`@[Ann x Lee](${A})`);
    expect(stripMentions(`hey ${t}!`)).toBe("hey @Ann x Lee!");
    expect(mentionsToMarkdownLinks(t)).toBe(`[@Ann x Lee](mention:${A})`);
  });
});

describe("visibility predicate", () => {
  const member = { memberId: A, isOfficer: false };
  const officer = { memberId: B, isOfficer: true };
  const open = { visibility: "all" };
  const thread = { visibility: "inherit", hidden: false, authorId: B };
  it("hides officer channels and officer-only threads from members", () => {
    expect(canSeeThread(member, { visibility: "officers" }, thread)).toBe(false);
    expect(canSeeThread(member, open, { ...thread, visibility: "officers" })).toBe(false);
    expect(canSeeThread(member, open, thread)).toBe(true);
    expect(canSeeThread(officer, { visibility: "officers" }, { ...thread, visibility: "officers" })).toBe(true);
  });
  it("shows hidden threads to officers and authors, hidden posts only to officers", () => {
    expect(canSeeThread(member, open, { ...thread, hidden: true })).toBe(false);
    expect(canSeeThread(member, open, { ...thread, hidden: true, authorId: A })).toBe(true);
    expect(canSeeThread(officer, open, { ...thread, hidden: true })).toBe(true);
    expect(canSeePost(member, { hidden: true, authorId: B })).toBe(false);
    expect(canSeePost(member, { hidden: true, authorId: A })).toBe(false);
    expect(canSeePost(officer, { hidden: true, authorId: A })).toBe(true);
    expect(canSeePost(member, { hidden: false, authorId: B })).toBe(true);
  });
});

describe("archived channels", () => {
  const member = { memberId: A, isOfficer: false };
  const officer = { memberId: B, isOfficer: true };
  const thread = { visibility: "inherit", hidden: false, authorId: A };
  it("hide their threads from members, authors included, but not from officers", () => {
    expect(canSeeThread(member, { visibility: "all", archived: true }, thread)).toBe(false);
    expect(canSeeThread(officer, { visibility: "all", archived: true }, thread)).toBe(true);
    expect(canSeeThread(member, { visibility: "all", archived: false }, thread)).toBe(true);
  });
});

describe("channel settings", () => {
  it("derives addresses from names", () => {
    expect(channelSlug("Rush & Recruitment 2027")).toBe("rush-recruitment-2027");
    expect(channelSlug("  Café Talk!  ")).toBe("cafe-talk");
    expect(channelSlug("🎉")).toBe("");
    expect(channelSlug("a".repeat(60)).length).toBe(40);
  });
  it("validates new channels", () => {
    const base = { name: "  Alumni   News ", description: "", visibility: "all", membersCanPost: true, slug: "" };
    expect(channelCreateSchema.parse(base)).toMatchObject({ name: "Alumni News", slug: "" });
    expect(channelCreateSchema.parse({ ...base, slug: " Alumni-News " }).slug).toBe("alumni-news");
    expect(channelCreateSchema.safeParse({ ...base, slug: "bad slug" }).success).toBe(false);
    expect(channelCreateSchema.safeParse({ ...base, slug: "double--dash" }).success).toBe(false);
    expect(channelCreateSchema.safeParse({ ...base, name: "   " }).success).toBe(false);
    expect(channelCreateSchema.safeParse({ ...base, visibility: "public" }).success).toBe(false);
    expect(channelEditSchema.safeParse({ ...base, name: "x".repeat(41) }).success).toBe(false);
  });
});
