import path from "node:path";
import { expect, test } from "@playwright/test";
import { loginAs, MEMBER, OFFICER } from "./helpers";
import { makeJpeg } from "./photo-helpers";

// Visual QA helper, only runs when SHOTS_DIR is set: SHOTS_DIR=/some/dir npx playwright test shots-gallery
const dir = process.env.SHOTS_DIR;
test.skip(!dir, "set SHOTS_DIR to capture screenshots");

const sizes = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } } as const;

// [filename, w, h, hue, title, tags]
const PHOTOS: [string, number, number, number, string, string[]][] = [
  ["IMG_20240915_140000.jpg", 1600, 1067, 12, "Homecoming tailgate", ["Event", "Game Day"]],
  ["IMG_20240915_150500.jpg", 1067, 1600, 30, "Class of 2008", ["Chapter"]],
  ["PXL_20240312_190000123.jpg", 1600, 900, 200, "Founders Day dinner", ["Formal", "Chapter"]],
  ["2024-03-10 service day.jpg", 1200, 1200, 130, "Habitat build", ["Philanthropy"]],
  ["IMG_20240301_101010.jpg", 1600, 1067, 280, "", ["School"]],
  ["Screenshot 2023-11-18 at 4.15.22 PM.jpg", 1400, 900, 330, "Officer transition", ["Leadership"]],
  ["IMG_20230520_183000.jpg", 1067, 1600, 60, "Reunion weekend", ["Event"]],
  ["IMG_20230520_190000.jpg", 1600, 1067, 170, "Reunion weekend, house tour", ["Event", "Chapter"]],
  ["WhatsApp Image 2022-04-02 at 21.10.00.jpg", 1600, 1200, 250, "Spring formal", ["Formal"]],
  ["IMG_20220401_200000.jpg", 1200, 1600, 300, "Spring formal, group photo", ["Formal", "Chapter"]],
  ["2019-04-12 retreat.jpg", 1800, 1000, 100, "Retreat sunrise", ["Leadership", "Event"]],
  ["2019-04-12 retreat 2.jpg", 1600, 1067, 90, "Retreat cabin", ["Event"]],
  ["IMG_20180908_120000.jpg", 1600, 1067, 340, "Game day, 2018", ["Game Day"]],
  ["IMG_20180907_090000.jpg", 1000, 1000, 220, "Parents weekend", ["Event", "School"]],
];

for (const [label, viewport] of Object.entries(sizes)) {
  test(`gallery screenshots ${label}`, async ({ browser }) => {
    const ctx = () => browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" });
    const shot = (page: import("@playwright/test").Page, name: string, fullPage = true) =>
      page.screenshot({ path: path.join(dir!, `${label}-${name}.png`), fullPage });

    const mc = await ctx();
    const m = await mc.newPage();
    await loginAs(m, MEMBER);
    const oc = await ctx();
    const o = await oc.newPage();
    await loginAs(o, OFFICER);

    // officer uploads a few, the member the rest (so the uploader filter has two names)
    const upload = async (page: typeof m, subset: typeof PHOTOS, review?: string) => {
      await page.goto("/gallery/upload");
      if (review) await shot(page, `${review}-empty`);
      const files = [];
      for (const [name, w, h, hue, , ] of subset) files.push({ name, mimeType: "image/jpeg", buffer: await makeJpeg(page, { w, h, hue, label: name.slice(0, 14) }) });
      await page.getByTestId("gallery-input").setInputFiles(files);
      const cards = page.getByTestId("upload-card");
      await expect(cards).toHaveCount(subset.length);
      for (let i = 0; i < subset.length; i++) {
        const [, , , , title, tags] = subset[i];
        if (title) await cards.nth(i).getByLabel("Title (optional)").fill(title);
        for (const t of tags) await cards.nth(i).getByRole("button", { name: t, exact: true }).click();
      }
      if (review) await shot(page, review);
      await page.getByRole("button", { name: new RegExp(`Upload ${subset.length} photos?`) }).click();
      await expect(page).toHaveURL(/\/gallery$/, { timeout: 60_000 });
    };
    await upload(o, PHOTOS.filter((_, i) => i % 4 === 1));
    await upload(m, PHOTOS.filter((_, i) => i % 4 !== 1).slice(0, 8), "upload-preview");
    await upload(m, PHOTOS.filter((_, i) => i % 4 !== 1).slice(8));

    await m.goto("/gallery");
    await expect.poll(() => m.getByTestId("photo-tile").count()).toBeGreaterThanOrEqual(PHOTOS.length); // desktop run left its photos behind
    for (const img of await m.locator("[data-testid=photo-tile] img").all()) {
      await img.scrollIntoViewIfNeeded(); // lazy images load when they near the viewport
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    }
    await m.evaluate(() => window.scrollTo(0, 0));
    await shot(m, "gallery");
    await shot(m, "gallery-viewport", false);
    if (label === "mobile") {
      await m.getByRole("button", { name: /^Filters/ }).click();
      await shot(m, "gallery-filters", false);
      await m.getByRole("button", { name: "Done" }).click();
    } else {
      await m.getByTestId("tag-filters").getByRole("link", { name: /^Event/ }).click();
      await shot(m, "gallery-filtered", false);
    }

    // lightbox with comments
    await m.goto("/gallery");
    await m.getByTestId("photo-tile").nth(2).click();
    await expect(m.getByTestId("lightbox-image")).toBeVisible();
    await expect.poll(() => m.getByTestId("lightbox-image").evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    await o.goto(`/gallery?photo=${await m.getByTestId("photo-tile").nth(2).getAttribute("data-photo-id")}`);
    await o.getByLabel("Add a comment").fill("Great shot! Brings back memories. See more at https://example.com/photos");
    await o.getByRole("button", { name: "Post", exact: true }).click();
    await expect(o.getByTestId("comment")).toHaveCount(1);
    await m.reload();
    await expect(m.getByTestId("comment")).toHaveCount(1);
    await expect.poll(() => m.getByTestId("lightbox-image").evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    await shot(m, "lightbox", false);
    if (label === "mobile") {
      await m.getByRole("button", { name: "Expand details" }).click();
      await shot(m, "lightbox-expanded", false);
    }
    await mc.close();
    await oc.close();
  });
}
