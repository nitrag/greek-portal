import path from "node:path";
import { expect, test } from "@playwright/test";

// Visual QA helper, only runs when SHOTS_DIR is set: SHOTS_DIR=/some/dir npm run test:e2e:setup
// Named a-* so it runs before setup.spec.ts creates the admin.
const dir = process.env.SHOTS_DIR;
test.skip(!dir, "set SHOTS_DIR to capture screenshots");

const sizes = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } } as const;

for (const [label, viewport] of Object.entries(sizes)) {
  test(`setup screenshot ${label}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" });
    const page = await ctx.newPage();
    await page.goto("/setup");
    await expect(page.getByRole("heading", { name: "Create admin" })).toBeVisible();
    await page.screenshot({ path: path.join(dir!, `setup-${label}.png`), fullPage: true });
    await ctx.close();
  });
}
