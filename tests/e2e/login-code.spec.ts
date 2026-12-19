import { expect, test } from "@playwright/test";
import { codeIn, linkIn, loginAs, loginWithCode, MEMBER, OFFICER, requestSignIn, RUN, signInEmails } from "./helpers";

test("sign in with the 6-digit code", async ({ page }) => {
  await loginWithCode(page, MEMBER);
  await expect(page).toHaveURL(/localhost:3101\/$/);
  await expect(page.getByRole("link", { name: /Discussion/ }).first()).toBeVisible();
});

test("one email carries both the link and the code", async ({ page }) => {
  await requestSignIn(page, OFFICER);
  const mails = await signInEmails(OFFICER);
  await new Promise((r) => setTimeout(r, 1000)); // a second message would have arrived by now
  const all = await signInEmails(OFFICER);
  expect(all).toHaveLength(1);
  expect(mails[0].Subject).toMatch(/^Your sign-in link and code for /);
  expect(linkIn(all[0].Text)).toBeTruthy();
  expect(codeIn(all[0].Text)).toMatch(/^\d{6}$/);
});

test("wrong code shows an error with attempts left; a used code cannot be reused", async ({ page, browser }) => {
  await requestSignIn(page, MEMBER);
  const code = codeIn((await signInEmails(MEMBER))[0].Text)!;
  const wrong = code === "000000" ? "111111" : "000000";
  await page.getByLabel("6-digit code").fill(wrong);
  await expect(page.locator("#code-error")).toContainText("not right. 4 attempts left");
  await expect(page).toHaveURL(/\/login/);

  await page.getByLabel("6-digit code").fill(code);
  await expect(page).toHaveURL(/localhost:3101\/$/);

  const other = await browser.newContext();
  const p2 = await other.newPage();
  await p2.goto("/login");
  await p2.getByLabel("Email address").fill(MEMBER);
  await p2.getByRole("button", { name: /Email me a sign-in link/ }).click();
  await p2.getByLabel("6-digit code").fill(code); // the first code, already used (a new one was issued)
  await expect(p2.locator("#code-error")).toContainText("not right");
  await expect(p2).toHaveURL(/\/login/);
  await other.close();
});

test("the link in the same email still works", async ({ page }) => {
  await loginAs(page, OFFICER);
  await expect(page).toHaveURL(/localhost:3101\/$/);
  await expect(page.getByRole("link", { name: /Admin/ }).first()).toBeVisible();
});

test("unknown email signing in with a code lands on /pending", async ({ page }) => {
  await loginWithCode(page, `codey-${RUN}@example.test`, "Cody Code");
  await expect(page).toHaveURL(/\/pending/);
  await expect(page.getByRole("heading", { name: "Waiting for approval" })).toBeVisible();
});

test("direct calls to the send endpoints are refused", async ({ request }) => {
  const r = await request.post("/api/auth/email-otp/send-verification-otp", { data: { email: MEMBER, type: "sign-in" }, headers: { origin: "http://localhost:3101" } });
  expect(r.status()).toBe(403);
});
