import path from "node:path";
import { expect, test } from "@playwright/test";
import { createEvent, nyDate } from "./calendar-helpers";
import { loginAs, MEMBER, OFFICER } from "./helpers";

// Visual QA helper, only runs when SHOTS_DIR is set: SHOTS_DIR=/some/dir npx playwright test shots-calendar
const dir = process.env.SHOTS_DIR;
test.skip(!dir, "set SHOTS_DIR to capture screenshots");

const sizes = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } } as const;

test("calendar screenshots", async ({ browser }) => {
  const oc = await browser.newContext({ viewport: sizes.desktop });
  const o = await oc.newPage();
  await loginAs(o, OFFICER);
  const first = await createEvent(o, { title: "Homecoming tailgate", date: nyDate(1), start: "11:00", end: "15:00", location: "Memorial Stadium, Springfield", link: "https://example.com/tickets", description: "Join us for **food, music and football**.\n\n- Bring a chair\n- Family welcome\n\nRSVP with the link above." });
  await createEvent(o, { title: "Chapter board meeting", date: nyDate(), start: "19:00", end: "20:30", location: "Video call" });
  await createEvent(o, { title: "Reunion weekend", date: nyDate(3), endDate: nyDate(5), allDay: true, location: "Chapter house" });
  await createEvent(o, { title: "Officers planning dinner", date: nyDate(3), start: "18:30", end: "20:30", officersOnly: true });
  await createEvent(o, { title: "Young members happy hour", date: nyDate(8), start: "18:00", end: "20:00", location: "Midtown, Atlanta" });
  await createEvent(o, { title: "Golf outing", date: nyDate(10), start: "09:00", end: "14:00", location: "East Lake Golf Club" });
  await createEvent(o, { title: "Scholarship dinner", date: nyDate(10), start: "18:00", end: "21:00" });
  await createEvent(o, { title: "Career panel", date: nyDate(10), start: "12:00", end: "13:00" });
  await createEvent(o, { title: "Panel follow-up", date: nyDate(10), start: "13:00", end: "14:00" });
  const cancelled = await createEvent(o, { title: "Spring formal (moved)", date: nyDate(5), start: "20:00", end: "23:00", location: "Piedmont Park" });
  await o.goto(cancelled);
  await o.getByRole("button", { name: "Cancel event" }).click();
  await o.getByRole("button", { name: "Yes, cancel event" }).click();
  await expect(o.getByText("This event was cancelled")).toBeVisible();

  for (const [label, viewport] of Object.entries(sizes)) {
    const mobile = label === "mobile";
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
    const p = await ctx.newPage();
    await loginAs(p, MEMBER);
    const shot = (name: string) => p.screenshot({ path: path.join(dir!, `calendar-${label}-${name}.png`), fullPage: true });

    await p.goto("/calendar?view=month");
    await expect(p.getByTestId("month-grid")).toBeVisible();
    await shot("month");
    await p.goto("/calendar?view=agenda");
    await expect(p.getByTestId("agenda")).toBeVisible();
    await shot("agenda");
    await p.goto(first);
    await p.getByRole("button", { name: "Add to calendar" }).click();
    await expect(p.getByRole("menuitem", { name: "Outlook.com" })).toBeVisible();
    await shot("event");
    await p.goto("/calendar");
    await p.getByRole("button", { name: "Subscribe", exact: true }).click();
    await expect(p.getByRole("link", { name: "Subscribe in Apple Calendar" })).toBeVisible();
    await shot("subscribe");
    await ctx.close();
  }

  // officer extras (desktop): the form
  await o.goto("/calendar/new");
  await o.screenshot({ path: path.join(dir!, "calendar-desktop-form.png"), fullPage: true });
  await oc.close();
});
