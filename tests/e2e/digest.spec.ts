import { expect, test } from "@playwright/test";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";

const MAILPIT = "http://localhost:8025/api/v1";

test("Weekly Digest email lists new threads for a default member", async ({ browser, request }) => {
  const secret = process.env.CRON_SECRET;
  test.skip(!secret, "CRON_SECRET not set");
  const title = `Digest topic ${RUN}`;
  const member = await newSession(browser, MEMBER); // links the member account
  const officer = await newSession(browser, OFFICER);
  await officer.page.goto("/c/general/new");
  await officer.page.getByLabel("Title").fill(title);
  await officer.page.locator("textarea[name=body]").fill("Something worth summarising.");
  await officer.page.getByRole("button", { name: "Post thread" }).click();
  await expect(officer.page.getByRole("heading", { name: title })).toBeVisible();

  const res = await request.get("/api/cron/digest", { headers: { authorization: `Bearer ${secret}` } });
  expect(res.ok()).toBeTruthy();
  expect((await res.json()).sent).toBeGreaterThanOrEqual(1);

  await expect
    .poll(async () => {
      const q = encodeURIComponent(`to:${MEMBER} subject:"Weekly Digest"`);
      const list = await (await fetch(`${MAILPIT}/search?query=${q}&limit=5`)).json();
      for (const m of list.messages ?? []) {
        const msg = await (await fetch(`${MAILPIT}/message/${m.ID}`)).json();
        if ((msg.Text ?? "").includes(title)) return true;
      }
      return false;
    })
    .toBe(true);
  await member.context.close();
  await officer.context.close();
});

test("the digest unsubscribe link works without signing in and only turns the digest off", async ({ browser, page }) => {
  test.skip(!process.env.CRON_SECRET, "CRON_SECRET not set");
  // read the unsubscribe link from the digest already sent to the member in the previous test
  let link = "";
  let headers: Record<string, string[]> = {};
  await expect
    .poll(async () => {
      const list = await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:${MEMBER} subject:"Weekly Digest"`)}&limit=5`)).json();
      for (const m of list.messages ?? []) {
        const msg = await (await fetch(`${MAILPIT}/message/${m.ID}`)).json();
        const found = /https?:\/\/[^\s"<]+\/unsubscribe\/digest\?t=[^\s"<]+/.exec(msg.Text ?? "")?.[0];
        if (found) {
          link = found;
          headers = await (await fetch(`${MAILPIT}/message/${m.ID}/headers`)).json();
          return true;
        }
      }
      return false;
    })
    .toBe(true);
  expect(headers["List-Unsubscribe-Post"]?.[0]).toBe("List-Unsubscribe=One-Click");
  expect(headers["List-Unsubscribe"]?.[0]).toContain("/api/unsubscribe/digest?t=");

  // no session in this page: the confirm page still works; visiting alone changes nothing
  await page.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await expect(page.getByRole("heading", { name: "Unsubscribe from the Weekly Digest?" })).toBeVisible();
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();

  // the member's profile shows the digest off, email mode untouched
  const member = await newSession(browser, MEMBER);
  await member.page.goto("/profile");
  await expect(member.page.getByLabel("Send Weekly Digest email")).not.toBeChecked();
  await expect(member.page.getByRole("radio", { name: /^My Activity/ })).toBeChecked();

  // a tampered token is refused
  await page.goto("/unsubscribe/digest?t=bogus.token");
  await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();

  // turn it back on for other specs
  await member.page.getByLabel("Send Weekly Digest email").check();
  await member.page.getByRole("button", { name: "Save profile" }).click();
  await expect(member.page.getByText("Profile saved")).toBeVisible();
  await member.context.close();
});
