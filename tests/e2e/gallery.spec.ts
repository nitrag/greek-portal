import fs from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";
import { findMail, makeJpeg } from "./photo-helpers";

test.describe.configure({ mode: "serial" });

const TAG = `retreat${RUN}`.slice(0, 28);
const TITLE_A = `Spring retreat ${RUN}`;
let member: { context: BrowserContext; page: Page };
let officer: { context: BrowserContext; page: Page };
let bytesA: Buffer; // 3000x2000 with EXIF date
let idA = "";
let idB = "";
let idC = "";

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  member = await newSession(browser, MEMBER);
  officer = await newSession(browser, OFFICER);
});
test.afterAll(async () => {
  await member.context.close();
  await officer.context.close();
});

const tiles = (page: Page) => page.getByTestId("photo-tile");
const tileIds = async (page: Page) => page.getByTestId("photo-tile").evaluateAll((els) => els.map((e) => e.getAttribute("data-photo-id")!));

test("upload preview shows each date with its source, then the gallery lists photos chronologically", async () => {
  const { page } = member;
  await page.goto("/gallery");
  await expect(page.getByText("No photos yet")).toBeVisible();
  await page.getByRole("link", { name: "Upload photos" }).first().click();
  await expect(page).toHaveURL(/\/gallery\/upload$/);

  bytesA = await makeJpeg(page, { w: 3000, h: 2000, hue: 210, label: "Retreat", exifDate: "2019:04:12 15:30:00" });
  const bytesB = await makeJpeg(page, { w: 800, h: 600, hue: 20, label: "Filename dated" });
  await page.getByTestId("gallery-input").setInputFiles([
    { name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: bytesA },
    { name: "IMG_20230101_120000.jpg", mimeType: "image/jpeg", buffer: bytesB },
  ]);
  const cards = page.getByTestId("upload-card");
  await expect(cards).toHaveCount(2);

  // A: EXIF date. B: date from the filename.
  await expect(cards.nth(0).getByLabel("Date taken")).toHaveValue("2019-04-12T15:30");
  await expect(cards.nth(0).getByTestId("date-source")).toHaveText(/EXIF/);
  await expect(cards.nth(1).getByLabel("Date taken")).toHaveValue("2023-01-01T12:00");
  await expect(cards.nth(1).getByTestId("date-source")).toHaveText(/filename/);

  // title, preset tag and a custom tag on A
  await cards.nth(0).getByLabel("Title (optional)").fill(TITLE_A);
  await cards.nth(0).getByRole("button", { name: "Event", exact: true }).click();
  const custom = cards.nth(0).getByLabel(/: add a tag/);
  await custom.fill(TAG.toUpperCase());
  await custom.press("Enter");
  await custom.fill(TAG); // same tag, different case: still one tag
  await custom.press("Enter");
  await expect(cards.nth(0).getByRole("button", { name: /^Remove tag/ })).toHaveCount(1);
  // batch tag on both
  await page.getByLabel("Tags for all photos: add a tag").fill("Chapter");
  await page.getByLabel("Tags for all photos: add a tag").press("Enter");
  await page.getByRole("button", { name: "Apply to all" }).click();

  // editing the date by hand flips the badge
  await cards.nth(1).getByLabel("Date taken").fill("2023-01-02T09:15");
  await expect(cards.nth(1).getByTestId("date-source")).toHaveText(/Set by hand/);
  await cards.nth(1).getByLabel("Date taken").fill("2023-01-01T12:00");

  await page.getByRole("button", { name: "Upload 2 photos" }).click();
  await expect(page).toHaveURL(/\/gallery$/, { timeout: 30_000 });

  await expect(tiles(page)).toHaveCount(2);
  const ids = await tileIds(page);
  [idB, idA] = ids; // newest first: 2023 then 2019
  await expect(page.getByTestId("month-heading")).toHaveText(["January 2023", "April 2019"]);
  await expect(tiles(page).nth(1)).toHaveAttribute("aria-label", TITLE_A);

  // oldest-first toggle reverses the order (and lives in the URL)
  await page.getByRole("link", { name: "Oldest first" }).click();
  await expect(page).toHaveURL(/sort=oldest/);
  await expect.poll(() => tileIds(page)).toEqual([idA, idB]);
  await page.getByRole("link", { name: "Newest first" }).click();
  await expect.poll(() => tileIds(page)).toEqual([idB, idA]);

  // thumbnails are the small ones; the grid image loads
  const img = tiles(page).first().locator("img");
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeLessThanOrEqual(600);
});

test("filters: tag, year and uploader", async () => {
  const { page } = member;
  await page.goto("/gallery");
  const tagFilters = page.getByTestId("tag-filters");
  await expect(tagFilters.getByRole("link", { name: /^Chapter\s*2$/ })).toBeVisible();

  await tagFilters.getByRole("link", { name: /^Event/ }).click();
  await expect(page).toHaveURL(/tags=event/);
  await expect.poll(() => tileIds(page)).toEqual([idA]);

  // custom tag appears with a count; multi-select narrows (A has both)
  await page.getByTestId("tag-filters").getByRole("link", { name: new RegExp(`^${TAG}`, "i") }).click();
  await expect.poll(() => tileIds(page)).toEqual([idA]);
  await page.goto("/gallery");

  await page.getByTestId("year-filters").getByRole("link", { name: /2023/ }).click();
  await expect(page).toHaveURL(/year=2023/);
  await expect.poll(() => tileIds(page)).toEqual([idB]);

  await page.goto("/gallery");
  await page.getByLabel("Uploaded by").selectOption({ label: "Max Member (2)" });
  await expect(page).toHaveURL(/by=/);
  await expect(tiles(page)).toHaveCount(2);
  await page.getByRole("link", { name: "My photos" }).click(); // toggles the same filter off
  await expect(page).not.toHaveURL(/by=/);
  await page.goto("/gallery?tags=nonexistent-tag");
  await expect(page.getByText("No photos match these filters")).toBeVisible();
});

test("lightbox: deep link, keyboard, 2200px display image, original download", async () => {
  const { page } = member;
  await page.goto("/gallery");
  await tiles(page).nth(1).click(); // A (2019)
  await expect(page).toHaveURL(new RegExp(`photo=${idA}`));
  const box = page.getByTestId("lightbox");
  await expect(box).toBeVisible();
  await expect(box.getByTestId("lightbox-title")).toHaveText(TITLE_A);
  await expect(box.getByTestId("lightbox-date")).toHaveText("April 12, 2019 at 3:30 PM EDT");
  await expect(box.getByTestId("lightbox-tags").getByText("Event")).toBeVisible();
  const uploader = box.getByTestId("lightbox-uploader");
  await expect(uploader).toContainText("Max Member");
  await expect(uploader).toHaveAttribute("href", /\/members\/[0-9a-f-]{36}$/);

  // display image: 3000x2000 became 2200x1467 (<= 2200), JPEG
  const image = box.getByTestId("lightbox-image");
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(2200);
  expect(await image.evaluate((el: HTMLImageElement) => el.naturalHeight)).toBe(1467);
  const redirect = await page.request.get(`/api/photos/${idA}/display`, { maxRedirects: 0 });
  expect(redirect.status()).toBe(302);
  // display/thumb URLs are stable for the UTC day (same signature) and the redirect is browser-cacheable until it ends; originals are not
  const again = await page.request.get(`/api/photos/${idA}/display`, { maxRedirects: 0 });
  expect(again.headers()["location"]).toBe(redirect.headers()["location"]);
  expect(redirect.headers()["location"]).toMatch(/X-Amz-Expires=172800/);
  expect(redirect.headers()["cache-control"]).toMatch(/^private, max-age=(\d+)$/);
  expect(Number(/max-age=(\d+)/.exec(redirect.headers()["cache-control"])![1])).toBeGreaterThanOrEqual(60);
  const thumbRes = await page.request.get(`/api/photos/${idA}/thumb`, { maxRedirects: 0 });
  expect(thumbRes.headers()["location"]).toMatch(/X-Amz-Expires=172800/);
  const orig = await page.request.get(`/api/photos/${idA}/original`, { maxRedirects: 0 });
  expect(orig.headers()["location"]).toMatch(/X-Amz-Expires=300/);
  expect(orig.headers()["cache-control"]).toBe("private, no-store");
  const shown = await fetch(redirect.headers()["location"]);
  expect(shown.headers.get("content-type")).toContain("image/jpeg");
  expect((await shown.arrayBuffer()).byteLength).toBeLessThan(bytesA.length * 2);

  // Download returns the original bytes under the original filename
  const [download] = await Promise.all([page.waitForEvent("download"), box.getByTestId("download-original").click()]);
  expect(download.suggestedFilename()).toBe("IMG_0001.jpg");
  expect(fs.readFileSync((await download.path())!).equals(bytesA)).toBe(true);

  // keyboard: newer photo is on the left
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(new RegExp(`photo=${idB}`));
  await expect(box.getByTestId("lightbox-title")).toHaveText("Untitled");
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(new RegExp(`photo=${idA}`));
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await expect(page).not.toHaveURL(/photo=/);

  // deep link opens straight into the lightbox
  await page.goto(`/gallery?photo=${idB}`);
  await expect(page.getByTestId("lightbox")).toBeVisible();
  await expect(page.getByTestId("lightbox-image")).toHaveAttribute("src", `/api/photos/${idB}/display`);
});

test("owner edits title, date and tags", async () => {
  const { page } = member;
  await page.goto(`/gallery?photo=${idB}`);
  const box = page.getByTestId("lightbox");
  await box.getByRole("button", { name: "Edit" }).click();
  await box.getByLabel("Title").fill("New Year hangout");
  await box.getByLabel("Date taken").fill("2022-12-31T23:30");
  await box.getByRole("button", { name: "Game Day", exact: true }).click();
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByTestId("lightbox-title")).toHaveText("New Year hangout");
  await expect(box.getByTestId("lightbox-date")).toHaveText("December 31, 2022 at 11:30 PM EST");
  await expect(box.getByText("From file modified date").or(box.getByText("Set by hand"))).toBeVisible();
  await expect(box.getByTestId("lightbox-tags").getByText("Game Day")).toBeVisible();
});

test("comments email the owner, then replies email earlier commenters; never the actor", async () => {
  const note1 = `Great one ${RUN}`;
  const note2 = `Thanks all ${RUN}`;
  const comment = async (page: Page, text: string) => {
    await page.getByLabel("Add a comment").fill(text);
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await expect(page.getByTestId("comments").getByText(text)).toBeVisible();
  };

  // officer comments on Max's photo -> Max is emailed, officer is not
  await officer.page.goto(`/gallery?photo=${idA}`);
  await comment(officer.page, note1);
  const toOwner = await findMail(MEMBER, note1);
  expect(toOwner?.subject).toContain(TITLE_A);
  expect(toOwner?.body).toContain("Olivia Officer commented on your photo");
  expect(toOwner?.body).toContain(`/gallery?photo=${idA}`);
  expect(await findMail(OFFICER, note1, 1500)).toBeNull();

  // owner replies -> the earlier commenter is emailed, the owner is not
  await member.page.goto(`/gallery?photo=${idA}`);
  await expect(member.page.getByTestId("comments").getByText(note1)).toBeVisible();
  await comment(member.page, note2);
  const toCommenter = await findMail(OFFICER, note2);
  expect(toCommenter?.body).toContain("Max Member");
  expect(await findMail(MEMBER, note2, 1500)).toBeNull();

  // the in-app notification links to the photo
  await member.page.goto("/notifications");
  await expect(member.page.getByRole("link", { name: /Olivia Officer commented on the photo/ }).first()).toHaveAttribute("href", `/gallery?photo=${idA}`);

  // officers can hide a comment; members do not get that control
  await officer.page.reload();
  await expect(member.page.getByRole("button", { name: "Hide" })).toHaveCount(0);
  await officer.page.getByTestId("comment").filter({ hasText: note2 }).getByRole("button", { name: "Hide" }).click();
  await expect(officer.page.getByTestId("comment").filter({ hasText: note2 }).getByText("hidden", { exact: true })).toBeVisible();
  await member.page.reload();
  await expect(member.page.getByTestId("comments").getByText(note2)).toHaveCount(0);
});

test("mode off: no email, but the in-app notification still arrives", async () => {
  // officer uploads a photo
  const { page } = officer;
  await page.goto("/gallery/upload");
  const buf = await makeJpeg(page, { w: 1200, h: 800, hue: 280, label: "Officer" });
  await page.getByTestId("gallery-input").setInputFiles({ name: "2020-06-15 officers.jpg", mimeType: "image/jpeg", buffer: buf });
  await expect(page.getByTestId("date-source")).toHaveText(/filename/);
  await page.getByLabel("Title (optional)").fill(`Officer retreat ${RUN}`);
  await page.getByRole("button", { name: "Upload 1 photo" }).click();
  await expect(page).toHaveURL(/\/gallery$/, { timeout: 30_000 });
  idC = (await tileIds(page)).find((id) => id !== idA && id !== idB)!;
  expect(idC).toBeTruthy();

  // officer turns email off
  await page.goto("/profile");
  await page.getByRole("radio", { name: /^None/ }).check();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText(/saved|updated|done/i).first()).toBeVisible();

  const text = `Nice officers ${RUN}`;
  await member.page.goto(`/gallery?photo=${idC}`);
  await member.page.getByLabel("Add a comment").fill(text);
  await member.page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(member.page.getByTestId("comments").getByText(text)).toBeVisible();
  expect(await findMail(OFFICER, text, 2000)).toBeNull();
  await page.goto("/notifications");
  await expect(page.getByRole("link", { name: /Max Member commented on the photo/ }).first()).toHaveAttribute("href", `/gallery?photo=${idC}`);

  // restore the default for other specs
  await page.goto("/profile");
  await page.getByRole("radio", { name: /^My Activity/ }).check();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText(/saved|updated|done/i).first()).toBeVisible();
});

test("members cannot delete others' photos; officers can remove them (audited), and removal is final", async () => {
  // Max opens Olivia's photo: no delete/remove/edit controls
  await member.page.goto(`/gallery?photo=${idC}`);
  const mbox = member.page.getByTestId("lightbox");
  await expect(mbox.getByTestId("lightbox-title")).toHaveText(`Officer retreat ${RUN}`);
  await expect(mbox.getByRole("button", { name: /Delete photo|Remove photo|Edit/ })).toHaveCount(0);
  await expect(mbox.getByTestId("download-original")).toBeVisible();

  // Olivia removes Max's photo A
  await officer.page.goto(`/gallery?photo=${idA}`);
  const obox = officer.page.getByTestId("lightbox");
  await expect(obox.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await obox.getByRole("button", { name: "Remove photo" }).click();
  await obox.getByRole("button", { name: "Yes, remove" }).click();
  await expect(tiles(officer.page).filter({ has: officer.page.locator(`[data-photo-id="${idA}"]`) })).toHaveCount(0);
  await expect.poll(async () => (await tileIds(officer.page)).includes(idA)).toBe(false);

  // gone for everyone: no image, not in the gallery
  for (const variant of ["display", "thumb", "original"]) {
    const r = await member.page.request.get(`/api/photos/${idA}/${variant}`, { maxRedirects: 0 });
    expect(r.status()).toBe(404);
  }
  await member.page.goto("/gallery");
  await expect.poll(async () => (await tileIds(member.page)).includes(idA)).toBe(false);
  await member.page.goto(`/gallery?photo=${idA}`);
  await expect(member.page.getByText("This photo is no longer available.")).toBeVisible();

  // the owner can delete their own
  await member.page.goto(`/gallery?photo=${idB}`);
  await member.page.getByTestId("lightbox").getByRole("button", { name: "Delete photo" }).click();
  await member.page.getByRole("button", { name: "Yes, delete" }).click();
  await expect.poll(async () => (await tileIds(member.page)).includes(idB)).toBe(false);
});
