import { expect, test, type Page } from "@playwright/test";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";

// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.1\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

const chooser = (page: Page) => page.getByTestId("attachment-input").last();

async function newThread(page: Page, title: string, extra?: () => Promise<void>) {
  await page.goto("/c/general/new");
  await page.getByLabel("Title").fill(title);
  await page.locator("textarea[name=body]").fill("Files below.");
  await extra?.();
  return page;
}

test("image + pdf on a reply: thumbnail, 302 download from storage, remove on edit", async ({ browser }) => {
  const title = `Photos ${RUN}`;
  const { page, context } = await newSession(browser, MEMBER);
  await newThread(page, title);
  await page.getByRole("button", { name: "Post thread" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  const reply = page.locator("textarea[name=body]").last();
  await reply.fill("Here are the photos and the flyer.");
  await chooser(page).setInputFiles([
    { name: "reunion.png", mimeType: "image/png", buffer: PNG },
    { name: "flyer.pdf", mimeType: "application/pdf", buffer: PDF },
  ]);
  await expect(page.getByText("2/10 files").last()).toBeVisible();
  await expect(page.getByText("Ready")).toHaveCount(2);
  await page.getByRole("button", { name: "Post reply" }).click();

  const thumb = page.locator("[data-testid=attachments] img[alt='reunion.png']");
  await expect(thumb).toBeVisible();
  await expect.poll(() => thumb.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  const link = page.getByRole("link", { name: /flyer\.pdf/ });
  await expect(link).toBeVisible();

  // the app answers 302 -> presigned storage URL, and the bytes are the uploaded file
  const res = await page.request.get((await link.getAttribute("href"))!, { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  const loc = res.headers()["location"];
  expect(loc).toContain("localhost:9000/greek-uploads-test/");
  expect(loc).toMatch(/X-Amz-Expires=300/); // attachments keep short-lived URLs
  expect(res.headers()["cache-control"]).toBe("private, no-store");
  const file = await fetch(loc);
  expect(file.status).toBe(200);
  expect(file.headers.get("content-disposition")).toContain("attachment");
  expect(Buffer.from(await file.arrayBuffer()).equals(PDF)).toBe(true);

  // remove the pdf while editing the reply
  await page.getByRole("button", { name: "Edit", exact: true }).last().click();
  await page.getByRole("button", { name: "Remove flyer.pdf" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("link", { name: /flyer\.pdf/ })).toHaveCount(0);
  await expect(thumb).toBeVisible();
  await context.close();
});

test("an 11th file is refused and a disallowed type is rejected", async ({ browser }) => {
  const { page, context } = await newSession(browser, MEMBER);
  await newThread(page, `Limits ${RUN}`);
  const eleven = Array.from({ length: 11 }, (_, i) => ({ name: `note-${i + 1}.txt`, mimeType: "text/plain", buffer: Buffer.from(`note ${i + 1}`) }));
  await chooser(page).setInputFiles(eleven);
  await expect(page.getByText("10/10 files")).toBeVisible();
  await expect(page.getByRole("alert").getByText(/at most 10 files/)).toBeVisible();
  await expect(page.getByText("note-11.txt", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Ready")).toHaveCount(10);
  await context.close();

  const s2 = await newSession(browser, MEMBER);
  await newThread(s2.page, `Types ${RUN}`);
  await chooser(s2.page).setInputFiles({ name: "evil.html", mimeType: "text/html", buffer: Buffer.from("<script>1</script>") });
  await expect(s2.page.getByRole("alert").getByText(/evil\.html: this file type is not allowed/)).toBeVisible();
  await expect(s2.page.getByText("0/10 files")).toBeVisible();
  await s2.context.close();
});

test("attachments on an officers-only thread are not downloadable by members", async ({ browser }) => {
  const title = `Officer files ${RUN}`;
  const officer = await newSession(browser, OFFICER);
  await newThread(officer.page, title, async () => {
    await officer.page.getByLabel("Visibility").selectOption("officers");
    await chooser(officer.page).setInputFiles({ name: "minutes.txt", mimeType: "text/plain", buffer: Buffer.from("private minutes") });
    await expect(officer.page.getByText("Ready")).toBeVisible();
  });
  await officer.page.getByRole("button", { name: "Post thread" }).click();
  const link = officer.page.getByRole("link", { name: /minutes\.txt/ });
  await expect(link).toBeVisible();
  const href = (await link.getAttribute("href"))!;
  expect((await officer.page.request.get(href, { maxRedirects: 0 })).status()).toBe(302);

  const member = await newSession(browser, MEMBER);
  const res = await member.page.request.get(href, { maxRedirects: 0 });
  expect([403, 404]).toContain(res.status());
  await officer.context.close();
  await member.context.close();
});
