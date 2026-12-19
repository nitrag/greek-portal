import { expect, test, type Page } from "@playwright/test";
import { createEvent, nyDate } from "./calendar-helpers";
import { loginAs, MEMBER, newSession, OFFICER, RUN } from "./helpers";
import { findMail } from "./photo-helpers";

test.describe.configure({ mode: "serial" });

async function newThread(page: Page, title: string, body: string) {
  await page.goto("/c/general/new");
  await page.getByLabel("Title").fill(title);
  await page.locator("textarea[name=body]").fill(body);
  await page.getByRole("button", { name: "Post thread" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  return page.url();
}

async function replyTo(page: Page, url: string, text: string) {
  await page.goto(url);
  await page.locator("textarea[name=body]").last().fill(text);
  await page.getByRole("button", { name: "Post reply" }).click();
  await expect(page.getByText(text).last()).toBeVisible();
  await expect(page.locator("textarea[name=body]").last()).toHaveValue("");
}

async function setEmailMode(page: Page, label: RegExp) {
  await page.goto("/profile");
  await page.getByRole("radio", { name: label }).check();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();
}

test("thread subscriptions: the author is emailed about replies until they unsubscribe", async ({ browser }) => {
  const title = `Subscribed thread ${RUN}`;
  const member = await newSession(browser, MEMBER);
  const officer = await newSession(browser, OFFICER);
  const url = await newThread(member.page, title, "Who can help set up?");
  await expect(member.page.getByText("You're subscribed because you started this thread.")).toBeVisible();

  // a reply by someone else emails the author (My Activity, no push in a browser tab)
  const first = `First reply ${RUN}`;
  await replyTo(officer.page, url, first);
  const mail = await findMail(MEMBER, first);
  expect(mail?.subject).toBe(`Reply: ${title}`);
  expect(mail?.body).toContain("subscribed to this thread (you started it)");
  expect(mail?.body).toContain("?unsubscribe=1");
  // the replier is now subscribed too
  await officer.page.reload();
  await expect(officer.page.getByText("You're subscribed because you replied.")).toBeVisible();

  // the author unsubscribes: no more reply emails
  await member.page.goto(url);
  await member.page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(member.page.getByText("You're not getting notifications about new replies.")).toBeVisible();
  const second = `Second reply ${RUN}`;
  await replyTo(officer.page, url, second);
  expect(await findMail(MEMBER, second, 2500)).toBeNull();

  // the officer gets the member's reply and unsubscribes from the email footer link (with a confirm step)
  const third = `Member reply ${RUN}`;
  await replyTo(member.page, url, third); // replying re-subscribes the member
  const toOfficer = await findMail(OFFICER, third);
  expect(toOfficer?.subject).toBe(`Reply: ${title}`);
  const unsub = /https?:\/\/\S+\?unsubscribe=1/.exec(toOfficer!.body)![0];
  await officer.page.goto(unsub.replace(/^https?:\/\/[^/]+/, ""));
  await officer.page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(officer.page.getByText("You've unsubscribed from this thread.")).toBeVisible();

  // replying after unsubscribing re-subscribed the member, now because they replied
  await member.page.reload();
  await expect(member.page.getByText("You're subscribed because you replied.")).toBeVisible();
  await member.context.close();
  await officer.context.close();
});

test("@all is offered to officers only and notifies everyone who can see the thread", async ({ browser }) => {
  const member = await newSession(browser, MEMBER);
  const officer = await newSession(browser, OFFICER);
  const url = await newThread(officer.page, `All hands ${RUN}`, "Agenda below.");

  await member.page.goto(url);
  await member.page.locator("textarea[name=body]").last().pressSequentially("ping @all");
  await expect(member.page.getByRole("option", { name: /^all$/ })).toHaveCount(0);

  await officer.page.goto(url);
  const box = officer.page.locator("textarea[name=body]").last();
  await box.pressSequentially("Meeting tonight @al");
  await officer.page.getByRole("option", { name: /^all$/ }).click();
  await expect(box).toHaveValue(/@\[all\]\(all\) $/);
  await officer.page.getByRole("button", { name: "Post reply" }).click();
  await expect(officer.page.locator(".mention-chip", { hasText: "@all" })).toBeVisible();

  await member.page.goto("/notifications");
  await expect(member.page.getByRole("link", { name: new RegExp(`Olivia Officer mentioned everyone in.*All hands ${RUN}`) }).first()).toBeVisible();
  await member.context.close();
  await officer.context.close();
});

test("All mode: new events notify; My Activity members don't see them", async ({ browser }) => {
  const member = await newSession(browser, MEMBER);
  const officer = await newSession(browser, OFFICER);
  await setEmailMode(member.page, /^All/);

  const title = `Alumni mixer ${RUN}`;
  await createEvent(officer.page, { title, date: nyDate(7) });
  await member.page.goto("/notifications");
  const item = member.page.getByRole("link", { name: new RegExp(`added an event:.*${title}`) }).first();
  await expect(item).toBeVisible();
  const mail = await findMail(MEMBER, title);
  expect(mail?.subject).toBe(`New event: ${title}`);

  // opening the event marks it read
  await item.click();
  await expect(member.page.getByRole("heading", { name: title })).toBeVisible();
  await member.page.goto("/notifications");
  await expect(member.page.getByRole("link", { name: new RegExp(title) }).first().locator(".bg-brand-accent")).toHaveCount(0);

  await setEmailMode(member.page, /^My Activity/);
  const quiet = `Quiet event ${RUN}`;
  await createEvent(officer.page, { title: quiet, date: nyDate(8) });
  await member.page.goto("/notifications");
  await expect(member.page.getByRole("link", { name: new RegExp(quiet) })).toHaveCount(0);
  await member.context.close();
  await officer.context.close();
});

test("officers set the unread-push email delay; out-of-range values are refused", async ({ browser }) => {
  const officer = await newSession(browser, OFFICER);
  await officer.page.goto("/admin/settings/notifications");
  const input = officer.page.getByLabel("Email members about unread push notifications after");
  await expect(input).toHaveValue("60");
  await input.fill("90");
  await officer.page.getByRole("button", { name: "Save settings" }).click();
  await expect(officer.page.getByText("Settings saved")).toBeVisible();
  await officer.page.reload();
  await expect(input).toHaveValue("90");

  // bypass the browser's min/max to check the server
  await input.evaluate((el) => el.removeAttribute("min"));
  await input.fill("2");
  await officer.page.getByRole("button", { name: "Save settings" }).click();
  await expect(officer.page.getByText("At least 5 minutes.")).toBeVisible();

  await input.fill("60");
  await officer.page.getByRole("button", { name: "Save settings" }).click();
  await expect(officer.page.getByText("Settings saved")).toBeVisible();
  await officer.context.close();
});

test("the service worker is public and never cached", async ({ request }) => {
  const res = await request.get("/sw.js", { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(await res.text()).toContain('addEventListener("push"');
});

test("installed app: a bottom banner offers push after login; Not now hides it for 14 days", async ({ browser }) => {
  // a browser tab never shows the banner
  const tab = await newSession(browser, MEMBER);
  await tab.page.goto("/");
  await expect(tab.page.getByRole("region", { name: "Turn on notifications" })).toHaveCount(0);
  await tab.context.close();

  // the installed iOS app reports navigator.standalone
  const context = await browser.newContext();
  await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  const page = await context.newPage();
  await loginAs(page, MEMBER);
  await page.goto("/");
  const banner = page.getByRole("region", { name: "Turn on notifications" });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole("button", { name: "Turn on" })).toBeVisible();
  // the profile has its own control: no banner there
  await page.goto("/profile");
  await expect(banner).toHaveCount(0);

  await page.goto("/");
  await banner.getByRole("button", { name: "Not now" }).click();
  await expect(banner).toHaveCount(0);
  const cookie = (await context.cookies()).find((c) => c.name === "push_prompt");
  expect(cookie?.value).toBe("later");
  const days = (cookie!.expires * 1000 - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(13.9);
  expect(days).toBeLessThanOrEqual(14);
  // the server leaves it out while the cookie is set
  await page.reload();
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(banner).toHaveCount(0);
  // after it expires it comes back
  await context.clearCookies({ name: "push_prompt" });
  await page.reload();
  await expect(banner).toBeVisible();
  await context.close();
});
