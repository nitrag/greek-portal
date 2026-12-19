import { describe, expect, it } from "vitest";
import { mentionToken, mentionsToMarkdownLinks, parseMentions, stripMentions } from "@/lib/mentions";
import { canSeePost, canSeeThread } from "@/server/discussion/visibility";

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
