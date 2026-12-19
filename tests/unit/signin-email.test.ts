import { describe, expect, it } from "vitest";
import { composeSignInEmail, formatCode } from "@/server/signin-email";

describe("sign-in email", () => {
  const mail = composeSignInEmail({ siteName: "Chap <&> Hall", url: "https://x.test/api/auth/magic-link/verify?token=a&callbackURL=%2F", otp: "123456", primaryColor: "#112233" });
  it("has one subject, the link and the spaced code in both bodies", () => {
    expect(mail.subject).toBe("Your sign-in link and code for Chap <&> Hall");
    for (const body of [mail.text, mail.html]) expect(body).toContain("123 456");
    expect(mail.text).toContain("https://x.test/api/auth/magic-link/verify?token=a&callbackURL=%2F");
    expect(mail.html).toContain('href="https://x.test/api/auth/magic-link/verify?token=a&amp;callbackURL=%2F"');
  });
  it("escapes the site name in html and ignores a bad color", () => {
    expect(mail.html).toContain("Chap &lt;&amp;&gt; Hall");
    expect(composeSignInEmail({ siteName: "A", url: "u", otp: "1", primaryColor: "red;x" }).html).not.toContain("red;x");
  });
  it("formats codes", () => expect(formatCode("000123")).toBe("000 123"));
});
