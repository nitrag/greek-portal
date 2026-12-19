import { expect, test } from "@playwright/test";
import { createEvent, nyDate } from "./calendar-helpers";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";

async function feedUrl(page: import("@playwright/test").Page) {
  await page.goto("/calendar");
  await page.getByRole("button", { name: "Subscribe", exact: true }).click();
  await expect(page.getByRole("link", { name: "Subscribe in Apple Calendar" })).toBeVisible();
  return page.locator("#feed-url").inputValue();
}

test("calendar: create, view, add, subscribe, reset, cancel", async ({ browser, playwright }) => {
  const o = await newSession(browser, OFFICER);
  const m = await newSession(browser, MEMBER);
  const anon = await playwright.request.newContext({ baseURL: "http://localhost:3101" });
  const title = `Member social ${RUN}`;
  const secret = `Officers lunch ${RUN}`;
  try {
    const path = await createEvent(o.page, { title, date: nyDate(), location: "100 Test Street, Atlanta", link: "https://example.com/rsvp", description: "Bring **friends**." });
    await createEvent(o.page, { title: secret, date: nyDate(), start: "12:00", end: "13:00", officersOnly: true });

    // month grid (desktop) and agenda
    await o.page.goto("/calendar");
    await expect(o.page.getByTestId("month-grid").getByRole("link", { name: title })).toBeVisible();
    await o.page.getByRole("link", { name: "Agenda" }).click();
    await expect(o.page.getByTestId("agenda").getByRole("link", { name: new RegExp(title) })).toBeVisible();

    // member: sees public event, not the officers-only one; cannot create
    await m.page.goto("/calendar");
    await expect(m.page.getByRole("link", { name: title })).toBeVisible();
    await expect(m.page.getByText(secret)).toHaveCount(0);
    await expect(m.page.getByRole("link", { name: "New event" })).toHaveCount(0);
    await m.page.goto("/calendar/new");
    await expect(m.page).not.toHaveURL(/calendar\/new/);

    // event page + add to calendar
    await m.page.goto(path);
    await expect(m.page.getByRole("heading", { name: title })).toBeVisible();
    await expect(m.page.getByRole("link", { name: "100 Test Street, Atlanta" })).toHaveAttribute("href", /google\.com\/maps/);
    await m.page.getByRole("button", { name: "Add to calendar" }).click();
    for (const name of ["Google Calendar", "Apple Calendar (.ics)", "Outlook (.ics)", "Outlook.com"]) {
      await expect(m.page.getByRole("menuitem", { name })).toBeVisible();
    }
    expect(await m.page.getByRole("menuitem", { name: "Google Calendar" }).getAttribute("href")).toContain("calendar.google.com/calendar/render?action=TEMPLATE");
    const icsHref = (await m.page.getByRole("menuitem", { name: "Apple Calendar (.ics)" }).getAttribute("href"))!;
    const ics = await m.page.request.get(icsHref);
    expect(ics.status()).toBe(200);
    expect(ics.headers()["content-type"]).toContain("text/calendar");
    expect(ics.headers()["content-disposition"]).toContain("attachment");
    expect(await ics.text()).toContain(`SUMMARY:${title}`);
    // officers-only event is not downloadable by a member
    const secretPath = (await createEvent(o.page, { title: `Hidden ${RUN}`, date: nyDate(1), officersOnly: true }));
    const hiddenId = secretPath.split("/").pop();
    expect((await m.page.request.get(`/api/calendar/events/${hiddenId}/ics`)).status()).toBe(404);
    expect((await m.page.goto(secretPath))?.status()).toBe(404);

    // subscription feed (no cookies)
    const url = await feedUrl(m.page);
    expect(url).toMatch(/\/api\/calendar\/feed\/[\w-]+\.ics$/);
    await expect(m.page.getByRole("button", { name: "Copy link" })).toBeVisible();
    const feed = await anon.get(url);
    expect(feed.status()).toBe(200);
    expect(feed.headers()["content-type"]).toContain("text/calendar");
    const body = await feed.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain(`SUMMARY:${title}`);
    expect(body).not.toContain(secret);
    expect((await anon.get(url.replace(/\.ics$/, ""))).status()).toBe(200);
    expect((await anon.get("/api/calendar/feed/not-a-real-token-at-all-1234.ics")).status()).toBe(404);

    const officerFeed = await (await anon.get(await feedUrl(o.page))).text();
    expect(officerFeed).toContain(`SUMMARY:${title}`);
    expect(officerFeed).toContain(`SUMMARY:${secret}`);

    // reset link
    await m.page.getByRole("button", { name: "Reset link" }).click();
    await m.page.getByRole("button", { name: "Yes, reset link" }).click();
    await expect(m.page.locator("#feed-url")).not.toHaveValue(url);
    const url2 = await m.page.locator("#feed-url").inputValue();
    expect((await anon.get(url)).status()).toBe(404);
    expect((await anon.get(url2)).status()).toBe(200);

    // cancel
    await o.page.goto(path);
    await o.page.getByRole("button", { name: "Cancel event" }).click();
    await o.page.getByRole("button", { name: "Yes, cancel event" }).click();
    await expect(o.page.getByText("This event was cancelled")).toBeVisible();
    const after = await (await anon.get(url2)).text();
    expect(after).toContain("STATUS:CANCELLED");
    expect(after).toContain("SEQUENCE:1");
    await m.page.goto("/calendar?view=agenda");
    await expect(m.page.getByText("Cancelled", { exact: true }).first()).toBeVisible();
  } finally {
    await anon.dispose();
    await o.context.close();
    await m.context.close();
  }
});

test("calendar disabled: pages and feed 404", async ({ browser, playwright }) => {
  const o = await newSession(browser, OFFICER);
  const m = await newSession(browser, MEMBER);
  const anon = await playwright.request.newContext({ baseURL: "http://localhost:3101" });
  const toggle = async (on: boolean) => {
    await o.page.goto("/admin/settings/features");
    const sw = o.page.getByRole("switch", { name: "Calendar" });
    if (on) await sw.check();
    else await sw.uncheck();
    await o.page.getByRole("button", { name: "Save settings" }).click();
    await expect(o.page.getByText("Settings saved")).toBeVisible();
  };
  try {
    const url = await feedUrl(m.page);
    expect((await anon.get(url)).status()).toBe(200);
    await toggle(false);
    expect((await m.page.goto("/calendar"))?.status()).toBe(404);
    expect((await anon.get(url)).status()).toBe(404);
  } finally {
    await toggle(true).catch(() => {});
    await anon.dispose();
    await o.context.close();
    await m.context.close();
  }
  
});
