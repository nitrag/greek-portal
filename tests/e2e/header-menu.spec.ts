import { expect, test } from "@playwright/test";
import { newSession, OFFICER } from "./helpers";

test("desktop: avatar menu has My Profile and Logout; Logout returns to /login", async ({ browser }) => {
  const { context, page } = await newSession(browser, OFFICER);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const n of ["Discussion", "Admin"]) await expect(nav.getByRole("link", { name: n })).toBeVisible();
  await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeHidden();

  const trigger = page.getByRole("button", { name: "Account menu" });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("menuitem")).toHaveText(["My Profile", "Logout"]); // nothing spilled at 1280

  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await page.getByRole("menuitem", { name: "My Profile" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("menu")).toHaveCount(0); // route change closes it

  await trigger.click();
  await page.getByRole("menuitem", { name: "Logout" }).click();
  await expect(page).toHaveURL(/\/login/);
  await context.close();
});

test("mobile 390: hamburger menu holds the links that do not fit", async ({ browser }) => {
  const { context, page } = await newSession(browser, OFFICER);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Account menu" })).toBeHidden();
  const burger = page.getByRole("button", { name: "Menu", exact: true });
  await expect(burger).toBeVisible();
  await burger.click();
  const items = page.getByRole("menuitem");
  await expect(items).toContainText(["Admin", "My Profile", "Logout"]); // last link spills first
  await items.filter({ hasText: "Admin" }).click();
  await expect(page).toHaveURL(/\/admin/);
  await burger.click();
  await expect(page.getByRole("menuitem", { name: "Admin" })).toHaveAttribute("aria-current", "page");
  await context.close();
});
