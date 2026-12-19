import { expect, test } from "@playwright/test";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";

test("thread, @mention notification and edited marker", async ({ browser }) => {
  const title = `Reunion planning ${RUN}`;
  const member = await newSession(browser, MEMBER);
  await member.page.goto("/c/general/new");
  await member.page.getByLabel("Title").fill(title);
  await member.page.locator("textarea[name=body]").fill("Who is in for homecoming weekend?");
  await member.page.getByRole("button", { name: "Post thread" }).click();
  await expect(member.page.getByRole("heading", { name: title })).toBeVisible();
  const threadUrl = member.page.url();

  // officer replies and @mentions the member via autocomplete
  const officer = await newSession(browser, OFFICER);
  await officer.page.goto(threadUrl);
  const box = officer.page.locator("textarea[name=body]").last();
  await box.pressSequentially("Count me in @Max");
  await officer.page.getByRole("option", { name: /Max Member/ }).click();
  await expect(box).toHaveValue(/@\[Max Member\]\([0-9a-f-]+\) $/);
  // the composer restores the caret in a requestAnimationFrame after a pick: let it run before typing on
  await officer.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  await box.pressSequentially("see you there");
  await officer.page.getByRole("button", { name: "Post reply" }).click();
  // Wait for the *posted* reply (the mention chip). getByText("Count me in") would match the textarea itself
  // (React mirrors its value into textContent), so it passes before the server action has stored the reply
  // and its notification; navigating away then raced the notification insert.
  await expect(officer.page.getByRole("link", { name: "@Max Member" })).toBeVisible();
  await expect(box).toHaveValue("");

  // member sees a notification
  await member.page.goto("/notifications");
  const item = member.page.getByRole("link", { name: new RegExp(`Olivia Officer.*${title}`) }).first();
  await expect(item).toBeVisible();
  await item.click();
  await expect(member.page.getByText("Count me in")).toBeVisible();

  // member edits their post; history appears
  await member.page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await member.page.locator("textarea[name=body]").first().fill("Who is in for homecoming weekend? Updated: Saturday.");
  await member.page.getByRole("button", { name: "Save changes" }).click();
  await expect(member.page.getByText("edited", { exact: true })).toBeVisible();
  await expect(member.page.getByText("view changes")).toHaveCount(0);

  // officer hides their reply: reason box appears only after clicking Hide
  await officer.page.reload();
  await expect(officer.page.getByPlaceholder("Reason")).toHaveCount(0);
  await officer.page.getByRole("button", { name: "Hide", exact: true }).click();
  await officer.page.getByPlaceholder("Reason").fill("off topic");
  await officer.page.getByRole("button", { name: "Confirm hide" }).click();
  await expect(officer.page.getByText("Count me in")).toBeVisible();
  await expect(officer.page.getByRole("button", { name: "Unhide" })).toBeVisible();

  // member sees only the placeholder, not the body
  await member.page.reload();
  await expect(member.page.getByText("This message has been removed by an Officer.")).toBeVisible();
  await expect(member.page.getByText("Count me in")).toHaveCount(0);
  await member.context.close();
  await officer.context.close();
});
