import { expect, test } from "@playwright/test";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";

const MAILPIT = "http://localhost:8025/api/v1";

test("weekly summary email lists new threads for a default member", async ({ browser, request }) => {
  const secret = process.env.CRON_SECRET;
  test.skip(!secret, "CRON_SECRET not set");
  const title = `Digest topic ${RUN}`;
  const member = await newSession(browser, MEMBER); // links the member account
  const officer = await newSession(browser, OFFICER);
  await officer.page.goto("/c/general/new");
  await officer.page.getByLabel("Title").fill(title);
  await officer.page.locator("textarea[name=body]").fill("Something worth summarising.");
  await officer.page.getByRole("button", { name: "Post thread" }).click();
  await expect(officer.page.getByRole("heading", { name: title })).toBeVisible();

  const res = await request.get("/api/cron/digest", { headers: { authorization: `Bearer ${secret}` } });
  expect(res.ok()).toBeTruthy();
  expect((await res.json()).sent).toBeGreaterThanOrEqual(1);

  await expect
    .poll(async () => {
      const q = encodeURIComponent(`to:${MEMBER} subject:summary`);
      const list = await (await fetch(`${MAILPIT}/search?query=${q}&limit=5`)).json();
      for (const m of list.messages ?? []) {
        const msg = await (await fetch(`${MAILPIT}/message/${m.ID}`)).json();
        if ((msg.Text ?? "").includes(title)) return true;
      }
      return false;
    })
    .toBe(true);
  await member.context.close();
  await officer.context.close();
});
