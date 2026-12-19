import { expect, test } from "@playwright/test";
import { MEMBER, newSession } from "./helpers";

test("profile settings persist and cannot escalate role", async ({ browser }) => {
  const { context, page } = await newSession(browser, MEMBER);
  await page.goto("/profile");
  await expect(page.getByLabel(/role/i)).toHaveCount(0);

  // four exclusive options; Weekly summary is the default
  await expect(page.getByRole("group", { name: "Email notifications" }).getByRole("radio")).toHaveCount(4);
  await expect(page.getByLabel(/Weekly summary/)).toBeChecked();

  await page.getByLabel("Preferred name").fill("Maxwell");
  await page.getByLabel("Show my phone numbers to other members").check();
  await page.getByLabel("Show my email to other members").uncheck();
  await page.getByRole("radio", { name: /^None/ }).check();
  // tamper: inject a role field the UI never offers
  await page.evaluate(() => {
    const f = document.querySelector("form")!;
    for (const [k, v] of [["role", "officer"], ["status", "active"]]) {
      const i = document.createElement("input");
      i.type = "hidden";
      i.name = k;
      i.value = v;
      f.appendChild(i);
    }
  });
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Preferred name")).toHaveValue("Maxwell");
  await expect(page.getByLabel("Show my phone numbers to other members")).toBeChecked();
  await expect(page.getByLabel("Show my email to other members")).not.toBeChecked();
  await expect(page.getByRole("radio", { name: /^None/ })).toBeChecked();

  // still just a member: admin area bounces
  await page.goto("/admin/members");
  await expect(page).toHaveURL(/localhost:3101\/$/);
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await context.close();
});
