import path from "node:path";
import { deflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { loginAs, MEMBER, OFFICER } from "./helpers";

// Visual QA helper, only runs when SHOTS_DIR is set: SHOTS_DIR=/some/dir npx playwright test shots-member
const dir = process.env.SHOTS_DIR;
test.skip(!dir, "set SHOTS_DIR to capture screenshots");

/** Generated 300x200 gradient PNG (wider than tall, so the square crop is exercised). */
function gradientPng(): Buffer {
  const w = 300, h = 200;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = 93 + Math.round((x / w) * 100);
      raw[o + 1] = 58 + Math.round((y / h) * 80);
      raw[o + 2] = 155;
    }
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const sizes = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } } as const;

for (const [label, viewport] of Object.entries(sizes)) {
  test(`member screenshots ${label}`, async ({ browser }) => {
    const mc = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" });
    const page = await mc.newPage();
    await loginAs(page, MEMBER);
    await page.goto("/profile");
    const href = (await page.getByRole("link", { name: "View my public profile" }).getAttribute("href"))!;
    await page.getByLabel("Bio", { exact: true }).fill(
      "Initiated in 2005. Currently an engineer in Atlanta, mentoring newer members.\n\n- Hiking the Appalachian Trail, one section a year\n- Coaching youth soccer\n\nAsk me about **resume reviews** or [my site](https://example.com).",
    );
    for (const [l, v] of [["Facebook", "max.member"], ["Instagram", "@maxmember"], ["Twitter / X", "@maxm"], ["YouTube", "@maxchannel"], ["LinkedIn", "max-member"], ["Website", "example.com"]] as const) {
      await page.getByLabel(l, { exact: true }).fill(v);
    }
    await page.getByLabel("Show my phone numbers to other members").check();
    await page.getByLabel("Phone", { exact: true }).fill("555-0142");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText("Profile saved")).toBeVisible();
    await page.getByTestId("photo-input").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: gradientPng() });
    await expect(page.getByRole("main").getByTestId("avatar-img")).toBeVisible();
    await expect.poll(() => page.getByRole("main").getByTestId("avatar-img").evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(512);
    await page.screenshot({ path: path.join(dir!, `${label}-profile.png`), fullPage: true });

    const oc = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" });
    const op = await oc.newPage();
    await loginAs(op, OFFICER);
    await op.goto(href);
    await expect(op.getByRole("main").getByTestId("avatar-img")).toBeVisible();
    await expect.poll(() => op.getByRole("main").getByTestId("avatar-img").evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(512);
    await op.screenshot({ path: path.join(dir!, `${label}-member-page.png`), fullPage: true });
    await mc.close();
    await oc.close();
  });
}
