import { expect, test, type Page } from "@playwright/test";
import { MEMBER, newSession, OFFICER } from "./helpers";

async function setFeature(page: Page, label: string, on: boolean) {
  await page.goto("/admin/settings/features");
  const sw = page.getByRole("switch", { name: label });
  if (on) await sw.check();
  else await sw.uncheck();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();
}

test("member cannot open admin settings", async ({ browser }) => {
  const m = await newSession(browser, MEMBER);
  await m.page.goto("/admin/settings");
  await expect(m.page.getByRole("switch")).toHaveCount(0);
  await expect(m.page).not.toHaveURL(/admin/);
  await m.context.close();
});

for (const f of [
  { label: "Photo gallery", link: "Gallery", path: "/gallery", extra: ["/gallery/upload"] },
  { label: "Member map", link: "Map", path: "/map", extra: [] as string[] },
  { label: "Calendar", link: "Calendar", path: "/calendar", extra: ["/calendar/new"] },
]) {
  test(`officer can disable and re-enable ${f.label}`, async ({ browser }) => {
    const o = await newSession(browser, OFFICER);
    const m = await newSession(browser, MEMBER);
    try {
      for (const s of [o, m]) {
        await s.page.goto("/");
        await expect(s.page.getByRole("link", { name: f.link, exact: true })).toBeVisible();
      }
      await setFeature(o.page, f.label, false);
      for (const s of [o, m]) {
        for (const p of [f.path, ...f.extra]) {
          const res = await s.page.goto(p);
          expect(res?.status()).toBe(404);
        }
        await s.page.goto("/");
        await expect(s.page.getByRole("link", { name: f.link, exact: true })).toHaveCount(0);
      }
      if (f.link === "Map") {
        await m.page.goto("/profile");
        await expect(m.page.getByLabel(/show me on the (member )?map/i)).toHaveCount(0);
      }
      await setFeature(o.page, f.label, true);
      for (const s of [o, m]) {
        const res = await s.page.goto(f.path);
        expect(res?.status()).toBe(200);
        await expect(s.page.getByRole("link", { name: f.link, exact: true })).toBeVisible();
      }
    } finally {
      await setFeature(o.page, f.label, true).catch(() => {});
      await o.context.close();
      await m.context.close();
    }
  });
}
