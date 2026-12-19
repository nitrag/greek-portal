import { describe, expect, it } from "vitest";
import { digestIsEmpty, renderDigest } from "@/server/digest";

const t = { id: "11111111-1111-1111-1111-111111111111", title: "Homecoming <plan>", channel: "General", author: "Max Member", replies: 1 };

describe("weekly digest", () => {
  it("is empty only without threads and activity", () => {
    expect(digestIsEmpty({ newThreads: [], active: [] })).toBe(true);
    expect(digestIsEmpty({ newThreads: [t], active: [] })).toBe(false);
  });
  it("counts new gallery photos and links to the gallery", () => {
    expect(digestIsEmpty({ newThreads: [], active: [], newPhotos: 3 })).toBe(false);
    const r = renderDigest({ newThreads: [], active: [], newPhotos: 3 }, "https://x.test");
    expect(r.text).toContain("3 new photos in the gallery");
    expect(r.text).toContain("https://x.test/gallery");
    expect(renderDigest({ newThreads: [t], active: [], newPhotos: 1 }, "https://x.test").html).toContain("1 new photo in the gallery");
  });
  it("renders links, escapes html and links to profile settings", () => {
    const r = renderDigest({ newThreads: [t], active: [{ id: "x", title: "Old one", channel: "General", newReplies: 3 }] }, "https://x.test");
    expect(r.subject).toMatch(/Weekly Digest/);
    expect(r.text).toContain("https://x.test/t/" + t.id);
    expect(r.text).toContain("3 new replies");
    expect(r.html).toContain("Homecoming &lt;plan&gt;");
    expect(r.html).toContain("https://x.test/profile");
  });
  it("lists upcoming events when present", () => {
    const upcomingEvents = [{ id: "e1", title: "Founders <Day>", startsAt: new Date("2026-03-07T00:30:00Z"), allDay: false }];
    const r = renderDigest({ newThreads: [t], active: [], upcomingEvents }, "https://x.test");
    expect(r.text).toContain("Upcoming events");
    expect(r.text).toContain("https://x.test/calendar/e1");
    expect(r.text).toContain("Fri, Mar 6, 7:30 PM EST");
    expect(r.html).toContain("Founders &lt;Day&gt;");
    expect(renderDigest({ newThreads: [t], active: [] }, "https://x.test").text).not.toContain("Upcoming events");
  });
  it("lists events added this week and counts them as news", () => {
    const newEvents = [{ id: "e2", title: "Alumni <BBQ>", startsAt: new Date("2026-04-04T16:00:00Z"), allDay: true }];
    expect(digestIsEmpty({ newThreads: [], active: [], newEvents })).toBe(false);
    const r = renderDigest({ newThreads: [], active: [], newEvents }, "https://x.test");
    expect(r.text).toContain("New events");
    expect(r.text).toContain("https://x.test/calendar/e2");
    expect(r.html).toContain("Alumni &lt;BBQ&gt;");
  });
  it("adds the unsubscribe link only when given", () => {
    const url = "https://x.test/unsubscribe/digest?t=abc";
    const r = renderDigest({ newThreads: [t], active: [] }, "https://x.test", undefined, url);
    expect(r.text).toContain(`Unsubscribe from the Weekly Digest: ${url}`);
    expect(r.html).toContain(url);
    expect(renderDigest({ newThreads: [t], active: [] }, "https://x.test").text).not.toContain("Unsubscribe");
  });
});
