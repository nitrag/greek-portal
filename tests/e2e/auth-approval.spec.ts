import { expect, test } from "@playwright/test";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";

test("officer and member sign in automatically", async ({ browser }) => {
  for (const [email, nav] of [
    [OFFICER, /Admin/],
    [MEMBER, /Discussion/],
  ] as const) {
    const { context, page } = await newSession(browser, email);
    await expect(page).toHaveURL(/localhost:3101\/$/);
    await expect(page.getByRole("link", { name: nav }).first()).toBeVisible();
    await context.close();
  }
});

test("unknown email waits for approval; officer approves one and denies another", async ({ browser }) => {
  const okEmail = `newbie-${RUN}@example.test`;
  const noEmail = `nope-${RUN}@example.test`;
  const newbie = await newSession(browser, okEmail, "Nina Newbie");
  const nope = await newSession(browser, noEmail, "Dave Denied");
  await expect(newbie.page).toHaveURL(/\/pending/);
  await expect(newbie.page.getByRole("heading", { name: "Waiting for approval" })).toBeVisible();
  await expect(nope.page).toHaveURL(/\/pending/);

  const officer = await newSession(browser, OFFICER);
  await officer.page.goto("/admin/requests");
  const approve = officer.page.locator(".card", { hasText: okEmail });
  await approve.getByRole("button", { name: "Approve as new member" }).click();
  await expect(officer.page.getByText(okEmail)).toHaveCount(0);
  await officer.page.locator(".card", { hasText: noEmail }).getByRole("button", { name: "Deny" }).click();
  await expect(officer.page.getByText(noEmail)).toHaveCount(0);

  await newbie.page.goto("/");
  await expect(newbie.page).toHaveURL(/localhost:3101\/$/);
  await expect(newbie.page.getByRole("link", { name: "Recent activity" }).first()).toBeVisible();

  await nope.page.goto("/pending");
  await expect(nope.page.getByRole("heading", { name: "Access not approved" })).toBeVisible();
  for (const s of [newbie, nope, officer]) await s.context.close();
});
