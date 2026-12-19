import { expect, type Page } from "@playwright/test";

const TZ = "America/New_York";

/** `YYYY-MM-DD` in the app time zone, `offset` days from today. */
export function nyDate(offset = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

export type NewEvent = {
  title: string;
  date: string;
  start?: string;
  end?: string;
  endDate?: string;
  allDay?: boolean;
  location?: string;
  link?: string;
  description?: string;
  officersOnly?: boolean;
};

/** Create an event through the form (as the signed-in officer) and return its URL path. */
export async function createEvent(page: Page, e: NewEvent): Promise<string> {
  await page.goto("/calendar/new");
  await page.getByLabel("Title").fill(e.title);
  if (e.allDay) await page.getByLabel("All-day event").check();
  await page.getByLabel("Start date").fill(e.date);
  if (e.endDate) await page.getByLabel("End date").fill(e.endDate);
  if (!e.allDay) {
    await page.getByLabel("Start time").fill(e.start ?? "19:00");
    await page.getByLabel("End time").fill(e.end ?? "21:00");
  }
  if (e.location) await page.getByLabel("Location").fill(e.location);
  if (e.link) await page.getByLabel("Link").fill(e.link);
  if (e.description) await page.getByLabel("Description").fill(e.description);
  if (e.officersOnly) await page.getByLabel("Who can see it").selectOption("officers");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("heading", { name: e.title })).toBeVisible();
  return new URL(page.url()).pathname;
}
