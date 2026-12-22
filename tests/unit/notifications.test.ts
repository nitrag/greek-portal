import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MENTION_ALL_TOKEN, mentionsAll, mentionsToMarkdownLinks, parseMentions, stripMentions } from "@/lib/mentions";
import { isAllOnlyKind, KIND_RANK, modeAllows, NOTIFICATION_KINDS, parseMode } from "@/lib/notification-modes";
import { parseNotificationSettings, notificationSettingsSchema, summaryDue } from "@/lib/notification-settings";
import { isPushEndpointAllowed } from "@/lib/push";
import { signUnsubscribeToken, TOKEN_TTL_MS, verifyUnsubscribeToken } from "@/server/unsubscribe-token";
import { groupKey, renderNotification, type NotificationDetail } from "@/server/notify-render";

const A = "11111111-1111-4111-8111-111111111111";

describe("notification modes", () => {
  it("My Activity covers participating kinds only; All covers everything; None nothing", () => {
    const participating = ["mention", "mention_all", "reply", "announcement", "photo_comment"];
    for (const k of NOTIFICATION_KINDS) {
      expect(modeAllows("all", k)).toBe(true);
      expect(modeAllows("off", k)).toBe(false);
      expect(modeAllows("participating", k)).toBe(participating.includes(k));
      expect(isAllOnlyKind(k)).toBe(!participating.includes(k));
    }
    expect(modeAllows("all", "bogus")).toBe(false);
  });
  it("parses unknown modes to the default", () => {
    expect(parseMode("all")).toBe("all");
    expect(parseMode("weekly_digest")).toBe("participating");
    expect(parseMode(undefined)).toBe("participating");
  });
  it("ranks the strongest reason first", () => {
    expect(KIND_RANK.mention).toBeGreaterThan(KIND_RANK.mention_all);
    expect(KIND_RANK.mention_all).toBeGreaterThan(KIND_RANK.announcement);
    expect(KIND_RANK.announcement).toBeGreaterThan(KIND_RANK.new_thread);
    expect(KIND_RANK.new_thread).toBeGreaterThan(KIND_RANK.reply);
    expect(KIND_RANK.reply).toBeGreaterThan(KIND_RANK.watched_reply);
  });
});

describe("@all mentions", () => {
  it("is not a member mention but is detected", () => {
    const body = `heads up ${MENTION_ALL_TOKEN} and @[Ann](${A})`;
    expect(parseMentions(body)).toEqual([{ id: A, name: "Ann" }]);
    expect(mentionsAll(body)).toBe(true);
    expect(mentionsAll(`@[Ann](${A})`)).toBe(false);
    expect(stripMentions(MENTION_ALL_TOKEN)).toBe("@all");
    expect(mentionsToMarkdownLinks(MENTION_ALL_TOKEN)).toBe("[@all](mention:all)");
  });
});

describe("push endpoint allowlist", () => {
  it("accepts the browser push services over https only", () => {
    expect(isPushEndpointAllowed("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPushEndpointAllowed("https://web.push.apple.com/QGx")).toBe(true);
    expect(isPushEndpointAllowed("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isPushEndpointAllowed("https://wns2-bl2p.notify.windows.com/w/?token=x")).toBe(true);
  });
  it("refuses anything else (SSRF)", () => {
    expect(isPushEndpointAllowed("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isPushEndpointAllowed("https://fcm.googleapis.com.evil.test/x")).toBe(false);
    expect(isPushEndpointAllowed("https://push.services.mozilla.com/x")).toBe(false);
    expect(isPushEndpointAllowed("https://169.254.169.254/latest")).toBe(false);
    expect(isPushEndpointAllowed("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(isPushEndpointAllowed("https://user:pw@fcm.googleapis.com/x")).toBe(false);
    expect(isPushEndpointAllowed("not a url")).toBe(false);
  });
});

describe("unsubscribe token", () => {
  const prev = process.env.UNSUBSCRIBE_SECRET;
  beforeEach(() => {
    process.env.UNSUBSCRIBE_SECRET = "test-secret";
  });
  afterEach(() => {
    process.env.UNSUBSCRIBE_SECRET = prev;
  });
  it("round-trips for 90 days", () => {
    const now = Date.UTC(2026, 0, 1);
    const t = signUnsubscribeToken(A, "digest-unsubscribe", now);
    expect(verifyUnsubscribeToken(t, "digest-unsubscribe", now)).toBe(A);
    expect(verifyUnsubscribeToken(t, "digest-unsubscribe", now + TOKEN_TTL_MS - 1)).toBe(A);
    expect(verifyUnsubscribeToken(t, "digest-unsubscribe", now + TOKEN_TTL_MS + 1)).toBeNull();
    expect(TOKEN_TTL_MS).toBe(90 * 24 * 3600_000);
  });
  it("rejects tampering, another secret and garbage", () => {
    const t = signUnsubscribeToken(A, "digest-unsubscribe");
    const [payload, mac] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ m: "22222222-2222-4222-8222-222222222222", p: "digest-unsubscribe", e: Date.now() + 1e9 })).toString("base64url");
    expect(verifyUnsubscribeToken(`${forged}.${mac}`, "digest-unsubscribe")).toBeNull();
    expect(verifyUnsubscribeToken(`${payload}.${mac}x`, "digest-unsubscribe")).toBeNull();
    expect(verifyUnsubscribeToken(`${t}.extra`, "digest-unsubscribe")).toBeNull();
    expect(verifyUnsubscribeToken("", "digest-unsubscribe")).toBeNull();
    process.env.UNSUBSCRIBE_SECRET = "other";
    expect(verifyUnsubscribeToken(t, "digest-unsubscribe")).toBeNull();
  });
});

describe("notification settings", () => {
  it("defaults to 60 minutes and validates the range", () => {
    expect(parseNotificationSettings(null)).toEqual({ emailFallbackMinutes: 60 });
    expect(parseNotificationSettings({ emailFallbackMinutes: 2 })).toEqual({ emailFallbackMinutes: 60 });
    expect(parseNotificationSettings({ emailFallbackMinutes: 90 })).toEqual({ emailFallbackMinutes: 90 });
    expect(notificationSettingsSchema.safeParse({ emailFallbackMinutes: "15" }).success).toBe(true);
    expect(notificationSettingsSchema.safeParse({ emailFallbackMinutes: "1441" }).success).toBe(false);
    expect(notificationSettingsSchema.safeParse({ emailFallbackMinutes: "1.5" }).success).toBe(false);
  });
  it("the morning summary is due once a day from 9am local time", () => {
    const tz = "America/New_York";
    const before = new Date("2026-03-02T13:30:00Z"); // 8:30 EST
    const after = new Date("2026-03-02T14:05:00Z"); // 9:05 EST
    expect(summaryDue(before, tz, null)).toEqual({ due: false, today: "2026-03-02" });
    expect(summaryDue(after, tz, null)).toEqual({ due: true, today: "2026-03-02" });
    expect(summaryDue(after, tz, "2026-03-02").due).toBe(false);
    expect(summaryDue(after, tz, "2026-03-01").due).toBe(true);
  });
});

describe("notification rendering", () => {
  const detail = (over: Partial<NotificationDetail>): NotificationDetail => ({
    id: "n1",
    kind: "reply",
    memberId: A,
    createdAt: new Date("2026-03-02T12:00:00Z"),
    readAt: null,
    pushedAt: null,
    recipient: { active: true, isOfficer: false, emailMode: "participating", pushMode: "participating" },
    actorId: "a1",
    actorName: "Olivia Officer",
    thread: { id: "t1", title: "Homecoming", type: "discussion", hidden: false, visibility: "inherit", authorId: "x", channelVisibility: "all", channelArchived: false },
    post: { id: "p1", body: "See @[Max](11111111-1111-4111-8111-111111111111) there", hidden: false, authorId: "a1" },
    photo: null,
    comment: null,
    event: null,
    subscriptionReason: "replied",
    ...over,
  });
  it("uses the current post text and says why", async () => {
    const r = await renderNotification([detail({})], "https://x.test");
    expect(r.subject).toBe("Reply: Homecoming");
    expect(r.what).toBe('Olivia Officer replied in "Homecoming"');
    expect(r.excerpt).toBe("See @Max there");
    expect(r.url).toBe("https://x.test/t/t1#post-p1");
    expect(r.because).toContain("subscribed to this thread (you replied)");
    expect(r.unsubscribeUrl).toBe("https://x.test/t/t1?unsubscribe=1");
  });
  it("merges several replies and lets a mention win", async () => {
    const two = await renderNotification([detail({ id: "a" }), detail({ id: "b", post: { id: "p2", body: "newest", hidden: false, authorId: "a1" } })], "https://x.test");
    expect(two.what).toBe('2 new replies in "Homecoming"');
    expect(two.excerpt).toBe("newest");
    const withMention = await renderNotification([detail({ id: "a", kind: "mention" }), detail({ id: "b" })], "https://x.test");
    expect(withMention.subject).toBe("Mention: Homecoming");
    expect(withMention.what).toBe('Olivia Officer mentioned you in "Homecoming"');
  });
  it("groups by thread, photo, event or upload batch", () => {
    expect(groupKey(detail({}))).toBe("thread:t1");
    expect(groupKey(detail({ thread: null, kind: "photo_upload", photo: { id: "ph", title: "", active: true, uploaderId: "a1" } }))).toBe("upload:a1");
    expect(groupKey(detail({ thread: null, kind: "photo_comment", photo: { id: "ph", title: "", active: true, uploaderId: "a1" } }))).toBe("photo:ph");
    expect(groupKey(detail({ thread: null, kind: "event", event: { id: "ev", title: "", startsAt: new Date(), allDay: true, visibility: "all" } }))).toBe("event:ev");
  });
});
