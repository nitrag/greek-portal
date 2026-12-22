import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { MEMBER, newSession, OFFICER, RUN } from "./helpers";

/** A tiny solid-color PNG, generated in memory. */
function makePng(w: number, h: number, rgb: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const loaded = (page: Page, testId: string) =>
  expect(page.getByTestId(testId)).toHaveJSProperty("naturalWidth", 120);

test("member cannot open branding settings", async ({ browser }) => {
  const m = await newSession(browser, MEMBER);
  await m.page.goto("/admin/settings");
  await expect(m.page.getByRole("heading", { name: "Branding" })).toHaveCount(0);
  await expect(m.page).not.toHaveURL(/admin/);
  await m.context.close();
});

test("officer sets name, logo and color; remove falls back to the wordmark", async ({ browser }) => {
  const NAME = `Test Lodge ${RUN}`;
  const o = await newSession(browser, OFFICER);
  const anon = await browser.newContext();
  const login = await anon.newPage();
  try {
    await o.page.goto("/admin/settings");
    await o.page.getByLabel("Site name").fill(NAME);
    await o.page.getByTestId("logo-input").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: makePng(120, 40, [200, 30, 30]) });
    await expect(o.page.getByTestId("logo-preview")).toBeVisible();
    await o.page.getByLabel("Primary color", { exact: true }).fill("#112233");
    await o.page.getByRole("button", { name: "Save branding" }).click();
    await expect(o.page.getByText("Branding saved")).toBeVisible();

    // header: logo image, title, css variable
    await o.page.goto("/");
    await expect(o.page.getByTestId("brand-logo")).toHaveAttribute("alt", NAME);
    await loaded(o.page, "brand-logo");
    await expect(o.page).toHaveTitle(new RegExp(`· ${NAME}$`));
    expect(await o.page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--brand-primary").trim())).toBe("#112233");

    // signed out: the public logo route serves the sign-in page
    await login.goto("/login");
    await expect(login).toHaveTitle(`Sign in · ${NAME}`);
    await expect(login.getByTestId("brand-logo")).toHaveAttribute("alt", NAME);
    await loaded(login, "brand-logo");
    const logoRes = await login.request.get("/api/branding/logo", { maxRedirects: 0 }); // streamed by the app, no redirect
    expect(logoRes.status()).toBe(200);
    expect(logoRes.headers()["content-type"]).toBe("image/png");
    expect(logoRes.headers()["cache-control"]).toBe("public, max-age=300"); // no ?v=

    // remove: text wordmark again, logo route 404
    await o.page.goto("/admin/settings");
    await o.page.getByRole("button", { name: "Remove" }).click();
    await expect(o.page.getByTestId("logo-preview")).toHaveCount(0);
    await o.page.goto("/");
    await expect(o.page.getByTestId("brand-wordmark")).toHaveText(NAME);
    await expect(o.page.getByTestId("brand-logo")).toHaveCount(0);
    expect((await login.request.get("/api/branding/logo", { maxRedirects: 0 })).status()).toBe(404);
  } finally {
    // reset to defaults
    await o.page.goto("/admin/settings");
    if (await o.page.getByRole("button", { name: "Remove" }).count()) await o.page.getByRole("button", { name: "Remove" }).click();
    await o.page.getByLabel("Site name").fill("Greek");
    await o.page.getByLabel("Primary color", { exact: true }).fill("#2F4B8A");
    await o.page.getByRole("button", { name: "Save branding" }).click().catch(() => {});
    await expect(o.page.getByText("Branding saved")).toBeVisible().catch(() => {});
    await anon.close();
    await o.context.close();
  }
});

test("officer uploads an app icon; manifest and icons are public, small icons are refused, remove falls back to a letter icon", async ({ browser }) => {
  const NAME = `Icon Lodge ${RUN}`;
  const o = await newSession(browser, OFFICER);
  const anon = await browser.newContext(); // no cookies, like an installer
  const head = await anon.newPage();
  try {
    await o.page.goto("/admin/settings");
    await o.page.getByLabel("Site name").fill(NAME);
    await o.page.getByLabel("Primary color", { exact: true }).fill("#112233");
    await o.page.getByRole("button", { name: "Save branding" }).click();
    await expect(o.page.getByText("Branding saved")).toBeVisible();

    // too small: refused with a clear message, nothing stored
    await o.page.getByTestId("icon-input").setInputFiles({ name: "small.png", mimeType: "image/png", buffer: makePng(300, 300, [10, 120, 60]) });
    await expect(o.page.getByTestId("icon-error")).toContainText("at least 512×512");

    await o.page.getByTestId("icon-input").setInputFiles({ name: "icon.png", mimeType: "image/png", buffer: makePng(600, 600, [10, 120, 60]) });
    await expect(o.page.getByTestId("icon-error")).toHaveCount(0);
    const preview = o.page.getByTestId("icon-preview");
    await expect(preview).toHaveAttribute("src", /\/api\/branding\/icon\/180\?v=\d+/);
    await expect.poll(() => preview.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(180);

    // manifest, public
    const res = await anon.request.get("/manifest.webmanifest", { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest).toMatchObject({ name: NAME, id: "/", start_url: "/", scope: "/", display: "standalone", theme_color: "#112233" });
    expect(manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`)).toEqual(["192x192:any", "512x512:any", "512x512:maskable"]);
    for (const i of manifest.icons) expect(i.src).toMatch(/^\/api\/branding\/icon\/(192|512|maskable)\?v=\d+$/);
    const v = /\?v=(\d+)/.exec(manifest.icons[0].src)![1];

    // icons, public, streamed, immutable with ?v=
    for (const size of ["48", "180", "192", "512", "maskable"]) {
      const r = await anon.request.get(`/api/branding/icon/${size}?v=${v}`, { maxRedirects: 0 });
      expect(r.status()).toBe(200);
      expect(r.headers()["content-type"]).toBe("image/png");
      expect(r.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
      expect(r.headers()["etag"]).toBeTruthy();
      const png = await r.body();
      expect(png.readUInt32BE(16)).toBe(size === "48" ? 48 : size === "180" ? 180 : size === "192" ? 192 : 512);
    }
    const noV = await anon.request.get("/api/branding/icon/180");
    expect(noV.headers()["cache-control"]).toBe("public, max-age=300");
    const etag = (await anon.request.get(`/api/branding/icon/180?v=${v}`)).headers()["etag"];
    expect((await anon.request.get(`/api/branding/icon/180?v=${v}`, { headers: { "if-none-match": etag } })).status()).toBe(304);
    expect((await anon.request.get("/api/branding/icon/64")).status()).toBe(404);

    // head tags (logged-out login page shares the root layout)
    await head.goto("/login");
    await expect(head.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", `/api/branding/icon/180?v=${v}`);
    await expect(head.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", NAME);
    await expect(head.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute("content", "yes");
    await expect(head.locator('link[rel="manifest"]')).toHaveAttribute("href", /manifest\.webmanifest/);
    await expect(head.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#112233");
    await expect(head.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
    await expect(head.locator('link[rel="icon"][sizes="192x192"]')).toHaveAttribute("href", `/api/branding/icon/192?v=${v}`);
    await expect(head.locator('link[rel="icon"][sizes="48x48"]')).toHaveAttribute("href", `/api/branding/icon/48?v=${v}`);
    await expect(head.locator('link[rel="icon"][href="/favicon.ico"]')).toHaveCount(0);

    // remove: generated letter icon, still a 200 PNG
    await o.page.getByRole("button", { name: "Remove icon" }).click();
    await expect(o.page.getByText("No icon uploaded")).toBeVisible();
    const fb = await anon.request.get("/api/branding/icon/512");
    expect(fb.status()).toBe(200);
    expect(fb.headers()["content-type"]).toBe("image/png");
    expect((await fb.body()).readUInt32BE(16)).toBe(512);
    const fm = await (await anon.request.get("/manifest.webmanifest")).json();
    expect(fm.icons[0].src).toMatch(/\?v=g[0-9a-z]+$/);
    const gv = /\?v=(g[0-9a-z]+)/.exec(fm.icons[0].src)![1];
    expect((await anon.request.get(`/api/branding/icon/192?v=${gv}`)).headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  } finally {
    await o.page.goto("/admin/settings");
    if (await o.page.getByRole("button", { name: "Remove icon" }).count()) await o.page.getByRole("button", { name: "Remove icon" }).click();
    await o.page.getByLabel("Site name").fill("Greek");
    await o.page.getByLabel("Primary color", { exact: true }).fill("#2F4B8A");
    await o.page.getByRole("button", { name: "Save branding" }).click().catch(() => {});
    await expect(o.page.getByText("Branding saved")).toBeVisible().catch(() => {});
    await anon.close();
    await o.context.close();
  }
});
