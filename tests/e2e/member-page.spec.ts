import { expect, test } from "@playwright/test";
import { MEMBER, newSession, OFFICER } from "./helpers";

// 1x1 PNG: the browser crops/resizes it to a 512x512 JPEG before upload
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const save = async (page: import("@playwright/test").Page) => page.getByRole("button", { name: "Save profile" }).click();

test("bio, links and photo show on the member page; limits and privacy hold", async ({ browser }) => {
  const me = await newSession(browser, MEMBER);
  const page = me.page;
  await page.goto("/profile");
  const href = await page.getByRole("link", { name: "View my public profile" }).getAttribute("href");
  expect(href).toMatch(/^\/members\/[0-9a-f-]{36}$/);

  // 5001 characters are refused (counter turns over the limit, server rejects)
  await page.getByLabel("Bio", { exact: true }).fill("x".repeat(5001));
  await expect(page.getByTestId("bio-count")).toHaveText("5001 / 5000");
  await save(page);
  await expect(page.getByRole("alert").filter({ hasText: /5000 characters/ })).toBeVisible();

  // a valid profile: handle + bare domain are normalised; phone stays private
  await page.getByLabel("Bio", { exact: true }).fill("Member since **2005**.\n\nLoves <b>hiking</b>.");
  await expect(page.getByTestId("bio-count")).toHaveText(/^\d+ \/ 5000$/);
  await page.getByLabel("Instagram").fill("@maxmember");
  await page.getByLabel("Website").fill("example.com/max");
  await page.getByLabel("Phone", { exact: true }).fill("555-0142");
  await page.getByLabel("Show my phone numbers to other members").uncheck();
  await save(page);
  await expect(page.getByText("Profile saved")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Instagram")).toHaveValue("https://www.instagram.com/maxmember");

  // bad hosts / schemes are refused
  await page.getByLabel("Facebook").fill("https://instagram.com/nope");
  await save(page);
  await expect(page.getByRole("alert").filter({ hasText: /Facebook/ })).toBeVisible();
  await page.getByLabel("Facebook").fill("javascript:alert(1)");
  await save(page);
  await expect(page.getByRole("alert").filter({ hasText: /Facebook/ })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Facebook")).toHaveValue("");

  // photo: initials first, then upload through the browser resize + presigned PUT
  await expect(page.getByRole("main").getByTestId("avatar-initials")).toBeVisible();
  await page.getByTestId("photo-input").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  const mine = page.getByRole("main").getByTestId("avatar-img");
  await expect(mine).toBeVisible();
  await expect.poll(() => mine.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(512);
  await expect(page.getByRole("button", { name: "Remove" })).toBeVisible();

  // another member's view
  const other = await newSession(browser, OFFICER);
  await other.page.goto(href!);
  await expect(other.page.getByRole("heading", { name: "Max Member" })).toBeVisible();
  await expect(other.page.getByTestId("member-bio")).toContainText("Member since 2005.");
  // raw HTML is dropped, never rendered
  await expect(other.page.getByTestId("member-bio").locator("b")).toHaveCount(0);
  await expect(other.page.getByText("Class year 2005")).toBeVisible();
  const insta = other.page.getByRole("link", { name: "Instagram" });
  await expect(insta).toHaveAttribute("href", "https://www.instagram.com/maxmember");
  await expect(insta).toHaveAttribute("rel", /noopener/);
  await expect(insta).toHaveAttribute("target", "_blank");
  await expect(other.page.getByRole("link", { name: "Website" })).toHaveAttribute("href", "https://example.com/max");
  await expect(other.page.getByText("555-0142")).toHaveCount(0); // show_phone is off
  await expect(other.page.getByRole("link", { name: "Edit in admin" })).toBeVisible();

  const src = await other.page.getByRole("main").getByTestId("avatar-img").getAttribute("src");
  expect(src).toMatch(/^\/api\/avatars\/[0-9a-f-]{36}\?v=\d+$/);
  const res = await other.page.request.get(src!, { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  expect(res.headers()["location"]).toContain("localhost:9000/greek-uploads-test/avatars/");
  const bytes = await fetch(res.headers()["location"]);
  expect(bytes.status).toBe(200);
  expect(bytes.headers.get("content-type")).toBe("image/jpeg");

  // signed-out requests get nothing
  const anon = await browser.newContext();
  const denied = await anon.request.get(`http://localhost:3101${src}`, { maxRedirects: 0 });
  expect([307, 401]).toContain(denied.status()); // login redirect or 401, never the image
  expect(denied.headers()["location"] ?? "").not.toContain("9000");
  await anon.close();

  // turning the privacy flag on reveals the phone
  await page.getByLabel("Show my phone numbers to other members").check();
  await save(page);
  await expect(page.getByText("Profile saved")).toBeVisible();
  await other.page.reload();
  await expect(other.page.getByText("555-0142")).toBeVisible();

  // officer moderation clears the photo
  await other.page.getByRole("link", { name: "Edit in admin" }).click();
  await other.page.getByRole("button", { name: "Remove photo" }).click();
  await expect(other.page.getByRole("button", { name: "Remove photo" })).toHaveCount(0);
  expect((await other.page.request.get(src!, { maxRedirects: 0 })).status()).toBe(404);

  // unknown / malformed ids are 404s
  expect((await other.page.goto("/members/not-a-uuid"))!.status()).toBe(404);
  await me.context.close();
  await other.context.close();
});
