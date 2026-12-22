import { describe, expect, it } from "vitest";
import { composeApprovalEmail, composePendingRequestsEmail } from "@/server/access-email";

describe("access approval email", () => {
  const mail = composeApprovalEmail({ siteName: "Chap <&> Hall", baseUrl: "https://x.test/", firstName: " Wynn ", primaryColor: "#112233" });
  it("links to sign-in and the profile page in both bodies", () => {
    expect(mail.subject).toBe("You're approved for Chap <&> Hall");
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain("https://x.test/login");
      expect(body).toContain("https://x.test/profile");
      expect(body).toContain("Hi Wynn,");
    }
  });
  it("escapes html, ignores a bad color, and greets without a name", () => {
    expect(mail.html).toContain("Chap &lt;&amp;&gt; Hall");
    const plain = composeApprovalEmail({ siteName: "A", baseUrl: "https://x.test", firstName: "<b>", primaryColor: "red;x" });
    expect(plain.html).not.toContain("red;x");
    expect(plain.html).toContain("Hi &lt;b&gt;,");
    expect(composeApprovalEmail({ siteName: "A", baseUrl: "https://x.test" }).text.startsWith("Hi,")).toBe(true);
  });
});

describe("pending access requests email", () => {
  const at = new Date("2026-12-22T02:18:00Z");
  const req = (i: number) => ({ name: `Person ${i}`, email: `p${i}@x.test`, createdAt: at });
  it("lists requests, links to the queue and escapes user-entered names", () => {
    const mail = composePendingRequestsEmail({
      siteName: "Chap",
      baseUrl: "https://x.test/",
      tz: "America/New_York",
      requests: [{ name: "<b>Wynn</b>", email: "w@x.test", createdAt: at }, { name: "a@x.test", email: "a@x.test", createdAt: at }],
    });
    expect(mail.subject).toBe("2 pending access requests for Chap");
    for (const body of [mail.text, mail.html]) expect(body).toContain("https://x.test/admin/requests");
    expect(mail.text).toContain("- <b>Wynn</b> <w@x.test> (requested Dec 21)");
    expect(mail.text).toContain("- a@x.test (requested Dec 21)");
    expect(mail.html).toContain("&lt;b&gt;Wynn&lt;/b&gt; &lt;w@x.test&gt;");
    expect(mail.html).not.toContain("<b>Wynn");
  });
  it("uses the singular and caps the list", () => {
    expect(composePendingRequestsEmail({ siteName: "C", baseUrl: "https://x.test", tz: "UTC", requests: [req(1)] }).subject).toBe("1 pending access request for C");
    const many = composePendingRequestsEmail({ siteName: "C", baseUrl: "https://x.test", tz: "UTC", requests: Array.from({ length: 13 }, (_, i) => req(i)) });
    expect(many.text).toContain("Person 9");
    expect(many.text).not.toContain("Person 10");
    expect(many.text).toContain("- and 3 more");
  });
});
