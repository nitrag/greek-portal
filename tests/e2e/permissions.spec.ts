import { expect, test } from "@playwright/test";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";

test("members are fenced out of Officers/Announcements; hidden threads disappear", async ({ browser }) => {
  const member = await newSession(browser, MEMBER);
  await expect(member.page.getByRole("link", { name: "General" }).first()).toBeVisible();
  await expect(member.page.getByRole("link", { name: "Officers" })).toHaveCount(0);
  await member.page.goto("/c/officers");
  await expect(member.page.getByRole("heading", { name: "Officers" })).toHaveCount(0);

  await member.page.goto("/c/announcements");
  await expect(member.page.getByRole("link", { name: /new thread|start/i })).toHaveCount(0);
  await member.page.goto("/c/announcements/new");
  await expect(member.page.getByRole("button", { name: "Post thread" })).toHaveCount(0);

  // officer posts in General, member opens it, officer hides it, member can no longer open it
  const title = `Moderation target ${RUN}`;
  const officer = await newSession(browser, OFFICER);
  await officer.page.goto("/c/general/new");
  await officer.page.getByLabel("Title").fill(title);
  await officer.page.locator("textarea[name=body]").fill("This will be hidden.");
  await officer.page.getByRole("button", { name: "Post thread" }).click();
  await expect(officer.page.getByRole("heading", { name: title })).toBeVisible();
  const url = officer.page.url();
  await member.page.goto(url);
  await expect(member.page.getByRole("heading", { name: title })).toBeVisible();

  await officer.page.getByText("Moderate").click();
  await officer.page.getByRole("button", { name: "Hide thread" }).click();
  await officer.page.getByPlaceholder("Reason").fill("test");
  await officer.page.getByRole("button", { name: "Confirm hide" }).click();
  await expect(officer.page.getByText("This thread is hidden")).toBeVisible();

  const res = await member.page.goto(url);
  expect(res?.status()).toBe(404);
  await expect(member.page.getByRole("heading", { name: title })).toHaveCount(0);
  await member.context.close();
  await officer.context.close();
});
