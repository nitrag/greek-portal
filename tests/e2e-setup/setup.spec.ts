import { expect, test } from "@playwright/test";
import { SETUP_TOKEN } from "../../playwright.setup.config";

// Runs against an empty (migrated, unseeded) database, in order, in one server (see playwright.setup.config.ts).
test.describe.configure({ mode: "serial" });

const EMAIL = "first.admin@example.test";

test("an empty site sends every entry point to /setup", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/setup$/);
  await page.goto("/pending");
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page.getByRole("heading", { name: "Create admin" })).toBeVisible();
  await expect(page.getByText("Create the first administrator account.")).toBeVisible();
});

test("create admin: token enforced, signs in, lands on branding with the welcome notice", async ({ page, browser }) => {
  await page.goto("/setup");
  // a second browser opens the form before setup finishes (used for the stale-submit check below)
  const other = await browser.newContext();
  const stale = await other.newPage();
  await stale.goto("http://localhost:3101/setup");

  await page.getByLabel("First name").fill("Ada");
  await page.getByLabel("Last name").fill("Admin");
  await page.getByLabel("Email address").fill(EMAIL);
  await page.getByLabel(/Site name/).fill("Test Chapter");
  await page.getByLabel("Setup token").fill("wrong-token");
  await page.getByRole("button", { name: "Create admin" }).click();
  await expect(page.getByText("That setup token is not correct.")).toBeVisible();
  await expect(page.getByLabel("First name")).toHaveValue("Ada");
  await expect(page).toHaveURL(/\/setup$/);

  await page.getByLabel("Setup token").fill(SETUP_TOKEN);
  await page.getByRole("button", { name: "Create admin" }).click();
  await expect(page).toHaveURL(/\/admin\/settings\/branding/);
  await expect(page.getByText("Welcome! Start by setting your site name and logo")).toBeVisible();
  await expect(page.getByRole("link", { name: "CSV import" }).last()).toBeVisible();
  await expect(page.getByRole("link", { name: "Access requests" }).last()).toBeVisible();
  await expect(page.getByLabel("Site name")).toHaveValue("Test Chapter");
  await expect(page.getByRole("button", { name: "Account menu" }).getByLabel("Ada Admin")).toBeVisible(); // header shows the admin
  // both settings tabs exist and the Admin "Settings" tab stays active
  await expect(page.getByRole("link", { name: "Features" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toBeVisible();

  // the setup page is closed now (signed in -> /)
  await page.goto("/setup");
  await expect(page).toHaveURL(/localhost:3101\/$/);
  // default channels were seeded by setup (no `npm run seed` needed)
  await expect(page.getByRole("link", { name: "General", exact: true }).locator("visible=true").first()).toBeVisible();

  // a stale form from before setup finished is rejected and creates nothing
  await stale.getByLabel("First name").fill("Eve");
  await stale.getByLabel("Last name").fill("Intruder");
  await stale.getByLabel("Email address").fill("eve@example.test");
  await stale.getByLabel("Setup token").fill(SETUP_TOKEN);
  await stale.getByRole("button", { name: "Create admin" }).click();
  await expect(stale.getByText("Setup is already complete. Sign in instead.")).toBeVisible();
  await other.close();
});

test("anonymous visitors now get the login page, not setup", async ({ page }) => {
  await page.goto("/login");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Test Chapter" })).toBeVisible();
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/login$/);
});
