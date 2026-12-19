import { expect, type Browser, type Page } from "@playwright/test";

const MAILPIT = "http://localhost:8025/api/v1";
export const OFFICER = "officer@example.test";
export const MEMBER = "member@example.test";
export const ALUMNI = "alumni@example.test";
export const INACTIVE = "inactive@example.test";

/** Unique-per-run suffix so titles never collide across reruns. */
export const RUN = Date.now().toString(36);

export type Mail = { Text: string; Subject: string };

/** Poll Mailpit until at least one sign-in email for `email` exists; returns all of them (newest first). */
export async function signInEmails(email: string): Promise<Mail[]> {
  const query = encodeURIComponent(`to:${email} subject:"sign-in"`);
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAILPIT}/search?query=${query}`)).json();
    const ids: string[] = (list.messages ?? []).map((m: { ID: string }) => m.ID);
    if (ids.length) {
      return Promise.all(ids.map(async (id) => {
        const msg = await (await fetch(`${MAILPIT}/message/${id}`)).json();
        return { Text: msg.Text ?? "", Subject: msg.Subject ?? "" };
      }));
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no sign-in email arrived for ${email}`);
}

export const linkIn = (text: string) => {
  const url = /https?:\/\/[^\s"<]+magic-link\/verify[^\s"<]*/.exec(text)?.[0];
  return url?.replace(/&amp;/g, "&");
};
export const codeIn = (text: string) => /code in the app:\s*(\d{3}) (\d{3})/.exec(text)?.slice(1, 3).join("");

async function magicLinkFor(email: string): Promise<string> {
  const url = linkIn((await signInEmails(email))[0].Text);
  if (!url) throw new Error(`no magic link in the email for ${email}`);
  return url;
}

export async function clearMail(email: string) {
  await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:${email}`)}`, { method: "DELETE" });
}

/** Submit the /login email form (stops on the "Check your email" step). */
export async function requestSignIn(page: Page, email: string, name = "") {
  await clearMail(email); // never pick up a stale link or code
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  if (name) await page.getByLabel(/Your name/).fill(name);
  await page.getByRole("button", { name: /Email me a sign-in link/ }).click();
  await expect(page.getByText("Check your email")).toBeVisible();
}

/** Submit /login for `email`, read the magic link from Mailpit and open it (the fast path). */
export async function loginAs(page: Page, email: string, name = "") {
  await requestSignIn(page, email, name);
  await page.goto(await magicLinkFor(email));
}

/** Submit /login for `email`, read the 6-digit code from Mailpit and type it into the page. */
export async function loginWithCode(page: Page, email: string, name = "") {
  await requestSignIn(page, email, name);
  const code = codeIn((await signInEmails(email))[0].Text);
  if (!code) throw new Error(`no code in the email for ${email}`);
  await page.getByLabel("6-digit code").fill(code);
}

/** A fresh browser context + page, logged in as `email`. */
export async function newSession(browser: Browser, email: string, name = "") {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginAs(page, email, name);
  return { context, page };
}
