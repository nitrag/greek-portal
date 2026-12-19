import { expect, test } from "@playwright/test";
import { MEMBER, newSession } from "./helpers";

test("profile settings persist and cannot escalate role", async ({ browser }) => {
  const { context, page } = await newSession(browser, MEMBER);
  await page.goto("/profile");
  await expect(page.getByLabel(/role/i)).toHaveCount(0);

  // three exclusive options; My Activity is the default; the Weekly Digest is its own checkbox, on by default
  await expect(page.getByRole("group", { name: "Email notifications" }).getByRole("radio")).toHaveCount(3);
  await expect(page.getByRole("radio", { name: /^My Activity/ })).toBeChecked();
  await expect(page.getByLabel("Send Weekly Digest email")).toBeChecked();
  // a browser tab (not the installed app) only gets the Home Screen hint for push
  await expect(page.getByText(/Add this site to your Home Screen to get push notifications/)).toBeVisible();

  await page.getByLabel("Preferred name").fill("Maxwell");
  await page.getByLabel("Show my phone numbers to other members").check();
  await page.getByLabel("Show my email to other members").uncheck();
  await page.getByRole("radio", { name: /^None/ }).check();
  await page.getByLabel("Send Weekly Digest email").uncheck();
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
  await expect(page.getByLabel("Send Weekly Digest email")).not.toBeChecked();

  // restore the defaults for other specs
  await page.getByRole("radio", { name: /^My Activity/ }).check();
  await page.getByLabel("Send Weekly Digest email").check();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();

  // still just a member: admin area bounces
  await page.goto("/admin/members");
  await expect(page).toHaveURL(/localhost:3101\/$/);
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await context.close();
});
