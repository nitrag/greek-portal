import { expect, test } from "@playwright/test";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";

const PDF = Buffer.from("%PDF-1.1\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

test("officer permanently deletes a thread only after both acknowledgements", async ({ browser }) => {
  const title = `Delete me ${RUN}`;
  const member = await newSession(browser, MEMBER);
  await member.page.goto("/c/general/new");
  await member.page.getByLabel("Title").fill(title);
  await member.page.locator("textarea[name=body]").fill("Something regrettable.");
  await member.page.getByRole("button", { name: "Post thread" }).click();
  await expect(member.page.getByRole("heading", { name: title })).toBeVisible();
  const url = member.page.url();

  // members never get the control
  await expect(member.page.getByText("Moderate")).toHaveCount(0);
  await expect(member.page.getByRole("button", { name: "Delete permanently…" })).toHaveCount(0);

  // an edit leaves a row in the append-only post_revisions table: the delete must still get through
  await member.page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await member.page.locator("textarea[name=body]").first().fill("Something regrettable, edited.");
  await member.page.getByRole("button", { name: "Save changes" }).click();
  await expect(member.page.getByText("edited", { exact: true })).toBeVisible();

  // a reply with a stored file
  const officer = await newSession(browser, OFFICER);
  await officer.page.goto(url);
  await officer.page.locator("textarea[name=body]").last().fill("Officer reply before the delete");
  await officer.page.getByTestId("attachment-input").last().setInputFiles([{ name: "minutes.pdf", mimeType: "application/pdf", buffer: PDF }]);
  await expect(officer.page.getByText("Ready")).toHaveCount(1);
  await officer.page.getByRole("button", { name: "Post reply" }).click();
  const fileLink = officer.page.getByRole("link", { name: /minutes\.pdf/ });
  await expect(fileLink).toBeVisible();
  const fileHref = (await fileLink.getAttribute("href"))!;
  const stored = (await officer.page.request.get(fileHref, { maxRedirects: 0 })).headers()["location"];
  expect((await fetch(stored)).status).toBe(200);

  await officer.page.getByText("Moderate").click();
  await officer.page.getByRole("button", { name: "Delete permanently…" }).click();
  const dialog = officer.page.getByRole("dialog", { name: "Permanently delete this thread?" });
  await expect(dialog).toBeVisible();
  const go = dialog.getByRole("button", { name: "Delete thread forever" });
  await expect(go).toBeDisabled();

  // one acknowledgement is not enough
  await dialog.getByRole("checkbox").check();
  await expect(go).toBeDisabled();
  await dialog.getByLabel(/to confirm/).fill("delete");
  await expect(go).toBeDisabled();

  // cancelling clears both
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await officer.page.getByRole("button", { name: "Delete permanently…" }).click();
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await expect(dialog.getByLabel(/to confirm/)).toHaveValue("");

  await dialog.getByRole("checkbox").check();
  await dialog.getByLabel(/to confirm/).fill("DELETE");
  await expect(go).toBeEnabled();
  await go.click();
  await expect(officer.page).toHaveURL(/\/c\/general\?deleted=1$/);
  await expect(officer.page.getByText("The thread was permanently deleted.")).toBeVisible();
  await expect(officer.page.getByRole("link", { name: title })).toHaveCount(0);

  // gone for everyone, officers included
  for (const p of [officer.page, member.page]) {
    const res = await p.goto(url);
    expect(res?.status()).toBe(404);
  }
  // the attachment is gone from the app and from storage
  expect((await officer.page.request.get(fileHref, { maxRedirects: 0 })).status()).toBe(404);
  await expect.poll(async () => (await fetch(stored)).status).toBe(404);
  await officer.page.goto(`/search?q=${encodeURIComponent("regrettable")}`);
  await expect(officer.page.getByRole("link", { name: title })).toHaveCount(0);
  await member.context.close();
  await officer.context.close();
});

test("officer creates, edits, reorders, archives, restores and deletes channels", async ({ browser }) => {
  const name = `Alumni News ${RUN}`;
  const slug = `alumni-news-${RUN}`;
  const officer = await newSession(browser, OFFICER);
  const member = await newSession(browser, MEMBER);
  const o = officer.page;
  try {
    await o.goto("/admin/settings/discussions");
    for (const n of ["General", "Board", "Announcements", "Officers"]) {
      await expect(o.getByRole("heading", { name: n, exact: true })).toBeVisible();
    }

    // create
    await o.getByLabel("Name").last().fill(name);
    await o.getByLabel("Description (optional)").last().fill("News from alumni");
    await o.getByRole("button", { name: "Create channel" }).click();
    await expect(o.getByText(`Channel created at /c/${slug}`)).toBeVisible();
    const row = o.getByTestId(`channel-${slug}`);
    await expect(row).toBeVisible();

    // same name again: a free address is derived; a typed taken address is refused
    await o.getByLabel("Name").last().fill(name);
    await o.getByLabel("Address (optional)").fill(slug);
    await o.getByRole("button", { name: "Create channel" }).click();
    await expect(o.getByText(`The address “${slug}” is already used by another channel.`)).toBeVisible();

    // members see it in the sidebar and can post
    await member.page.goto("/");
    await expect(member.page.getByRole("link", { name }).first()).toBeVisible();
    await member.page.goto(`/c/${slug}/new`);
    await member.page.getByLabel("Title").fill(`First in ${RUN}`);
    await member.page.locator("textarea[name=body]").fill("Hello alumni");
    await member.page.getByRole("button", { name: "Post thread" }).click();
    await expect(member.page.getByRole("heading", { name: `First in ${RUN}` })).toBeVisible();
    const threadUrl = member.page.url();

    // edit: officers only
    await row.getByText(`Edit ${name}`).click();
    await row.getByLabel("Who can see it").selectOption("officers");
    await row.getByRole("button", { name: "Save channel" }).click();
    await expect(row.locator(".badge", { hasText: "Officers only" })).toBeVisible();
    await member.page.goto("/");
    await expect(member.page.getByRole("link", { name })).toHaveCount(0);
    await row.getByText(`Edit ${name}`).click();
    await row.getByLabel("Who can see it").selectOption("all");
    await row.getByRole("button", { name: "Save channel" }).click();
    await expect(row.locator(".badge", { hasText: "Officers only" })).toHaveCount(0);

    // reorder: move up one place
    const before = await o.locator("[data-testid^=channel-]").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    await row.getByRole("button", { name: `Move ${name} up` }).click();
    await expect
      .poll(() => o.locator("[data-testid^=channel-]").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))))
      .not.toEqual(before);

    // a channel with threads cannot be deleted, only archived (reload: the member posted after this page loaded)
    await o.reload();
    await expect(row.getByText("1 thread", { exact: false })).toBeVisible();
    await expect(row.getByRole("button", { name: "Delete…" })).toHaveCount(0);
    await row.getByRole("button", { name: "Archive" }).click();
    await expect(o.getByRole("heading", { name: "Archived" })).toBeVisible();
    await expect(o.getByTestId(`channel-${slug}`).locator(".badge", { hasText: "Archived" })).toBeVisible();

    // archived: gone for members, read-only for officers
    await member.page.goto("/");
    await expect(member.page.getByRole("link", { name })).toHaveCount(0);
    expect((await member.page.goto(threadUrl))?.status()).toBe(404);
    expect((await member.page.goto(`/c/${slug}`))?.status()).toBe(404);
    await o.goto(threadUrl);
    await expect(o.getByText(/is archived\. Its threads are read-only/)).toBeVisible();
    await expect(o.getByRole("button", { name: "Post reply" })).toHaveCount(0);
    await o.goto(`/c/${slug}`);
    await expect(o.getByRole("link", { name: "New thread" })).toHaveCount(0);

    // restore
    await o.goto("/admin/settings/discussions");
    await o.getByTestId(`channel-${slug}`).getByRole("button", { name: "Restore" }).click();
    await expect(o.getByRole("heading", { name: "Archived" })).toHaveCount(0);
    await member.page.goto(threadUrl);
    await expect(member.page.getByRole("heading", { name: `First in ${RUN}` })).toBeVisible();

    // an empty channel can be deleted, after a confirm click
    const empty = `Scratch ${RUN}`;
    await o.getByLabel("Name").last().fill(empty);
    await o.getByRole("button", { name: "Create channel" }).click();
    const scratch = o.getByTestId(`channel-scratch-${RUN}`);
    await expect(scratch).toBeVisible();
    await scratch.getByRole("button", { name: "Delete…" }).click();
    await scratch.getByRole("button", { name: `Delete ${empty}` }).click();
    await expect(scratch).toHaveCount(0);
  } finally {
    await member.context.close();
    await officer.context.close();
  }
});

test("posting an announcement asks the officer to confirm notifying everyone", async ({ browser }) => {
  const title = `Announce ${RUN}`;
  const officer = await newSession(browser, OFFICER);
  await officer.page.goto("/c/announcements/new");
  await officer.page.getByLabel("Title").fill(title);
  await officer.page.locator("textarea[name=body]").fill("Chapter meeting moved to Thursday.");
  await officer.page.getByLabel("Type").selectOption("announcement");
  await officer.page.getByRole("button", { name: "Post thread" }).click();

  const dialog = officer.page.getByRole("dialog", { name: "Notify all members?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("every active member");

  // cancelling posts nothing
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(officer.page).toHaveURL(/\/c\/announcements\/new$/);

  // officers-only visibility changes who is told
  await officer.page.getByLabel("Visibility").selectOption("officers");
  await officer.page.getByRole("button", { name: "Post thread" }).click();
  await expect(officer.page.getByRole("dialog", { name: "Notify all officers?" })).toBeVisible();
  await officer.page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await officer.page.getByLabel("Visibility").selectOption("inherit");

  await officer.page.getByRole("button", { name: "Post thread" }).click();
  await dialog.getByRole("button", { name: "Post and notify everyone" }).click();
  await expect(officer.page.getByRole("heading", { name: title })).toBeVisible();
});

test("a discussion thread posts without the announcement prompt", async ({ browser }) => {
  const title = `No prompt ${RUN}`;
  const officer = await newSession(browser, OFFICER);
  await officer.page.goto("/c/general/new");
  await officer.page.getByLabel("Title").fill(title);
  await officer.page.locator("textarea[name=body]").fill("Just a discussion.");
  await officer.page.getByRole("button", { name: "Post thread" }).click();
  await expect(officer.page.getByRole("heading", { name: title })).toBeVisible();
});
