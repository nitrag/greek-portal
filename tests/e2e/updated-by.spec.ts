import { expect, test } from "@playwright/test";
import { ALUMNI, MEMBER, newSession, OFFICER, RUN } from "./helpers";

test("member saves own profile -> /profile says 'by you'; officer sees it on the member page", async ({ browser }) => {
  const member = await newSession(browser, MEMBER);
  await member.page.goto("/profile");
  await member.page.getByLabel("Preferred name").fill(`Maxi${RUN}`);
  await member.page.getByRole("button", { name: "Save profile" }).click();
  await expect(member.page.getByText("Profile saved")).toBeVisible();
  await member.page.reload();
  await expect(member.page.getByTestId("last-updated")).toContainText(/Last updated .* by you/);

  await member.context.close();

  const officer = await newSession(browser, OFFICER);
  await officer.page.goto("/admin/members?q=Member");
  await officer.page.getByRole("link", { name: "Member, Max" }).click();
  await expect(officer.page.getByTestId("last-updated")).toContainText(/by\s+Max/);
  const memberUrl = officer.page.url().replace("/admin/members/", "/members/");
  await officer.page.goto(memberUrl);
  await expect(officer.page.getByTestId("last-updated")).toContainText("Last updated");
  await officer.context.close();

  const other = await newSession(browser, ALUMNI);
  await other.page.goto(memberUrl);
  await expect(other.page.getByTestId("last-updated")).toHaveCount(0);
  await other.context.close();
});

test("alumni-role member can log in and post like a member", async ({ browser }) => {
  const title = `Alumni post ${RUN}`;
  const { page, context } = await newSession(browser, ALUMNI);
  await page.goto("/profile");
  await expect(page.getByText("Alumni", { exact: false }).first()).toBeVisible();
  await page.goto("/c/general/new");
  await page.getByLabel("Title").fill(title);
  await page.locator("textarea[name=body]").fill("Alumni checking in.");
  await page.getByRole("button", { name: "Post thread" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.goto("/admin/members");
  await expect(page).not.toHaveURL(/admin/); // not elevated
  await context.close();
});
