import path from "node:path";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "../../scripts/test-db";
import { newSession, OFFICER } from "./helpers";

test("CSV import preview -> confirm; edit member; last officer is protected", async ({ browser }) => {
  const { context, page } = await newSession(browser, OFFICER);

  await page.goto("/admin/import");
  await page.setInputFiles("input[type=file]", path.join(__dirname, "../fixtures/members-sample.csv"));
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.locator("form .card").first()).toContainText(/\d+\s*new/);
  const summary = await page.locator("form .card").first().innerText();
  const newCount = Number(/(\d+)\s*new/.exec(summary)![1]);
  expect(newCount).toBeGreaterThan(0);
  // the fixture contains a possible duplicate (same name + year); skip it
  await page.getByLabel("import anyway").uncheck();
  await page.getByRole("button", { name: "Confirm and apply" }).click();
  const result = page.getByRole("status").filter({ hasText: "Import applied" });
  await expect(result).toContainText(`${newCount - 1} new`);
  await expect(page.getByRole("button", { name: "Confirm and apply" })).toHaveCount(0);

  // geocoding starts by itself after the import (fake geocoder in e2e)
  const pool = new Pool({ connectionString: testDatabaseUrl().url, max: 1 });
  await expect
    .poll(async () => (await pool.query("select geocode_status from members where last_name = 'Sampleton'")).rows[0]?.geocode_status, { timeout: 15_000 })
    .toBe("ok");
  await pool.end();

  await page.goto("/admin/members?q=Testperson");
  await expect(page.getByRole("link", { name: "Testperson, Alex" })).toBeVisible();
  // graduated in the fixture -> imported as Alumni; status and role in Capital Case; imported by this officer
  const alexRow = page.getByRole("row").filter({ hasText: "Testperson, Alex" });
  await expect(alexRow).toContainText("Alumni");
  await expect(alexRow).toContainText("Active");
  await expect(alexRow).toContainText("by Olivia Officer");

  // edit title
  await page.getByRole("link", { name: "Testperson, Alex" }).click();
  await page.getByLabel("Officer title").fill("Membership Chair");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.goto("/admin/members?q=Testperson");
  await expect(page.getByText("Membership Chair")).toBeVisible();
  await page.getByRole("link", { name: "Testperson, Alex" }).click();
  await expect(page.getByTestId("last-updated")).toContainText(/Last updated .* by\s+Olivia Officer/);

  // demote the only officer (self)
  await page.goto("/admin/members?q=Officer");
  await page.getByRole("link", { name: "Officer, Olivia" }).click();
  await page.getByLabel("Role").selectOption({ label: "Member" });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/last active officer/i)).toBeVisible();
  await context.close();
});
