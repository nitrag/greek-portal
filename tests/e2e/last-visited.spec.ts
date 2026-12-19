import { expect, test } from "@playwright/test";
import { MEMBER, newSession, OFFICER } from "./helpers";

test("admin list shows Last visited; touching it does not change 'Last updated'", async ({ browser }) => {
  const member = await newSession(browser, MEMBER);
  await member.page.goto("/");
  await member.context.close();

  const { page, context } = await newSession(browser, OFFICER);
  await page.goto("/admin/members?q=Member");
  const maxRow = page.getByRole("row").filter({ hasText: "Member, Max" });
  // fire-and-forget touch runs after the response; poll until it lands
  await expect(async () => {
    await page.goto("/admin/members?q=Member");
    await expect(maxRow.getByTestId("last-visited")).toHaveText(/just now|\dm ago/);
  }).toPass({ timeout: 15_000 });

  // never-logged-in (inactive, never linked) person
  await page.goto("/admin/members?q=Inactive");
  const ivyRow = page.getByRole("row").filter({ hasText: "Inactive, Ivy" });
  await expect(ivyRow.getByTestId("last-visited")).toHaveText("Never");
  await expect(ivyRow.getByTestId("last-visited").locator("span")).toHaveAttribute("title", "Hasn't signed in yet");

  // sort by last visited: members with a visit come before never-visited ones
  await page.goto("/admin/members?sort=last_visited");
  const cells = await page.getByTestId("last-visited").allInnerTexts();
  const firstNever = cells.indexOf("Never");
  expect(firstNever).toBeGreaterThan(0);
  expect(cells.slice(firstNever).every((c) => c === "Never")).toBe(true);

  // another visit by the member within the throttle window must not change updated_at
  await page.goto("/admin/members?q=Member");
  await page.getByRole("link", { name: "Member, Max" }).click();
  await expect(page.getByText(/Last visited: (just now|\dm ago)/)).toBeVisible();
  const before = await page.getByTestId("last-updated").innerText();
  const m2 = await newSession(browser, MEMBER);
  await m2.page.goto("/");
  await m2.context.close();
  await page.reload();
  expect(await page.getByTestId("last-updated").innerText()).toBe(before);
  await context.close();
});
