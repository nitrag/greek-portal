import { describe, expect, it } from "vitest";
import { BIO_MAX, bioLength, validateBio } from "@/lib/bio";
import { avatarKeyPrefix, initialsOf, isAvatarKeyFor } from "@/lib/avatar";
import { normalizeSocial, type SocialPlatform } from "@/lib/social";

const url = (p: SocialPlatform, v: string) => {
  const r = normalizeSocial(p, v);
  return r.ok ? r.url : `ERR:${r.error}`;
};
const rejected = (p: SocialPlatform, v: string) => expect(normalizeSocial(p, v).ok).toBe(false);

describe("social normaliser", () => {
  it("turns handles into canonical https URLs", () => {
    expect(url("instagram", "@max.member")).toBe("https://www.instagram.com/max.member");
    expect(url("instagram", "max_m")).toBe("https://www.instagram.com/max_m");
    expect(url("x", "@maxm")).toBe("https://x.com/maxm");
    expect(url("youtube", "@maxchannel")).toBe("https://www.youtube.com/@maxchannel");
    expect(url("youtube", "maxchannel")).toBe("https://www.youtube.com/@maxchannel");
    expect(url("linkedin", "max-member")).toBe("https://www.linkedin.com/in/max-member");
    expect(url("facebook", "max.member")).toBe("https://www.facebook.com/max.member");
  });

  it("normalises full URLs, including twitter.com and host-only forms", () => {
    expect(url("x", "https://twitter.com/maxm?lang=en")).toBe("https://x.com/maxm");
    expect(url("x", "http://www.x.com/maxm/")).toBe("https://x.com/maxm");
    expect(url("instagram", "instagram.com/maxm/?hl=en")).toBe("https://www.instagram.com/maxm");
    expect(url("linkedin", "https://www.linkedin.com/in/max-member/")).toBe("https://www.linkedin.com/in/max-member");
    expect(url("youtube", "https://m.youtube.com/@maxchannel")).toBe("https://www.youtube.com/@maxchannel");
    expect(url("youtube", "https://youtube.com/channel/UCabc123")).toBe("https://www.youtube.com/channel/UCabc123");
    expect(url("facebook", "https://facebook.com/profile.php?id=1000123456")).toBe("https://www.facebook.com/profile.php?id=1000123456");
  });

  it("treats blank as cleared", () => {
    expect(normalizeSocial("instagram", "   ")).toEqual({ ok: true, url: null });
  });

  it("rejects the wrong host for platform fields", () => {
    rejected("instagram", "https://facebook.com/maxm");
    rejected("x", "https://evil.example/maxm");
    rejected("linkedin", "https://linkedin.com.evil.example/in/max");
    rejected("facebook", "https://notfacebook.com/max");
    rejected("youtube", "https://youtube.com/watch?v=abc");
  });

  it("rejects javascript: and other non-http schemes", () => {
    for (const p of ["facebook", "instagram", "x", "youtube", "linkedin", "website"] as const) {
      rejected(p, "javascript:alert(1)");
      rejected(p, "JaVaScRiPt:alert(1)");
      rejected(p, "data:text/html,hi");
    }
    rejected("website", "ftp://example.com");
    rejected("website", "mailto:a@example.com");
  });

  it("validates the website field", () => {
    expect(url("website", "https://example.com/about/")).toBe("https://example.com/about");
    expect(url("website", "http://example.com")).toBe("http://example.com");
    expect(url("website", "example.com")).toBe("https://example.com");
    rejected("website", "not a url");
    rejected("website", "https://user:pw@example.com");
    rejected("website", "localhost");
    rejected("website", "https://example.com/" + "a".repeat(400));
  });

  it("rejects malformed handles", () => {
    rejected("instagram", "bad handle!");
    rejected("x", "waytoolonghandle_over_15");
  });
});

describe("bio length", () => {
  it("accepts up to 5000 characters and rejects 5001", () => {
    expect(validateBio("a".repeat(BIO_MAX))).toBeNull();
    expect(validateBio("a".repeat(BIO_MAX + 1))).toMatch(/5000/);
  });
  it("counts CRLF as one character and code points as one", () => {
    expect(bioLength("a\r\nb")).toBe(3);
    expect(bioLength("😀".repeat(5000))).toBe(5000);
    expect(validateBio("abc\r\n".repeat(1250))).toBeNull();
  });
});

describe("avatar keys", () => {
  const id = "11111111-2222-4333-8444-555555555555";
  const other = "99999999-2222-4333-8444-555555555555";
  it("only accepts keys under the caller's own prefix", () => {
    const ok = `${avatarKeyPrefix(id)}aaaaaaaa-2222-4333-8444-555555555555.jpg`;
    expect(isAvatarKeyFor(id, ok)).toBe(true);
    expect(isAvatarKeyFor(other, ok)).toBe(false);
    expect(isAvatarKeyFor(id, `posts/2026/01/${id}/x.jpg`)).toBe(false);
    expect(isAvatarKeyFor(id, `${avatarKeyPrefix(id)}../x.jpg`)).toBe(false);
  });
  it("builds initials", () => {
    expect(initialsOf("max member")).toBe("MM");
    expect(initialsOf("Cher")).toBe("C");
  });
});
