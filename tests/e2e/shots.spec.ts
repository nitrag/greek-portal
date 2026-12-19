import path from "node:path";
import { expect, test } from "@playwright/test";
import { loginAs, MEMBER, newSession, OFFICER, RUN } from "./helpers";

// Visual QA helper, only runs when SHOTS_DIR is set: SHOTS_DIR=/some/dir npx playwright test shots
const dir = process.env.SHOTS_DIR;
test.skip(!dir, "set SHOTS_DIR to capture screenshots");

const sizes = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } } as const;

for (const [label, viewport] of Object.entries(sizes)) {
  test(`screenshots ${label}`, async ({ browser }) => {
    const shot = async (page: import("@playwright/test").Page, name: string) =>
      page.screenshot({ path: path.join(dir!, `${label}-${name}.png`), fullPage: true });
    const ctx = () => browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" });

    const anon = await (await ctx()).newPage();
    await anon.goto("/login");
    await shot(anon, "login");

    // pending
    const pc = await ctx();
    const pp = await pc.newPage();
    await loginAs(pp, `shots-${label}-${RUN}@example.test`, "Pat Pending");
    await expect(pp).toHaveURL(/pending/);
    await shot(pp, "pending");

    const officerCtx = await ctx();
    const o = await officerCtx.newPage();
    await loginAs(o, OFFICER);
    await o.goto("/c/general/new");
    await o.getByLabel("Title").fill(`Homecoming ${label} tailgate plans and a deliberately long title to test wrapping`);
    await o.locator("textarea[name=body]").fill("Let's meet **Saturday** at the chapter house.\n\n- bring chairs\n- bring friends\n\nVery-long-unbroken-string-" + "x".repeat(80));
    await shot(o, "new-thread");
    await o.getByRole("button", { name: "Post thread" }).click();
    await o.waitForURL(/\/t\//);
    await o.locator("textarea[name=body]").last().fill("Count me in!");
    await o.getByRole("button", { name: "Post reply" }).click();
    await expect(o.getByText("Count me in!")).toBeVisible();
    await shot(o, "thread");
    await o.goto("/");
    await shot(o, "home");
    if (label === "mobile") {
      await o.getByText("Channels").first().click();
      await shot(o, "home-drawer-open");
    }
    await o.goto("/c/general");
    await shot(o, "channel");
    await o.goto("/profile");
    await shot(o, "profile");
    await o.goto("/admin/members");
    await shot(o, "admin-members");
    await o.goto("/admin/requests");
    await shot(o, "admin-requests");
    await o.goto("/admin/import");
    await o.setInputFiles("input[type=file]", path.join(__dirname, "../fixtures/members-sample.csv"));
    await o.getByRole("button", { name: "Preview import" }).click();
    await expect(o.getByRole("button", { name: "Confirm and apply" })).toBeVisible();
    await shot(o, "admin-import-preview");
    await o.goto("/notifications");
    await shot(o, "notifications");

    const m = await newSession(browser, MEMBER);
    await m.page.setViewportSize(viewport);
    await m.page.goto("/");
    await shot(m.page, "member-home");
    for (const c of [pc, officerCtx, m.context]) await c.close();
  });
}
