import { describe, expect, it } from "vitest";
import { composeApprovalEmail } from "@/server/access-email";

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
