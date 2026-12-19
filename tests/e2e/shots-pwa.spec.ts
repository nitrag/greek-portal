import path from "node:path";
import { test } from "@playwright/test";
import { newSession, OFFICER } from "./helpers";

// Visual QA helper, only runs when SHOTS_DIR is set: SHOTS_DIR=/some/dir npx playwright test shots-pwa
const dir = process.env.SHOTS_DIR;
test.skip(!dir, "set SHOTS_DIR to capture screenshots");

const sizes = { desktop: { width: 1280, height: 900 }, mobile: { width: 390, height: 844 } } as const;

for (const [label, viewport] of Object.entries(sizes)) {
  test(`branding icon ${label}`, async ({ browser }) => {
    const o = await newSession(browser, OFFICER);
    await o.page.setViewportSize(viewport);
    try {
      await o.page.goto("/admin/settings");
      await o.page.getByLabel("Site name").fill("Sigma Chapter");
      await o.page.getByRole("button", { name: "Save branding" }).click();
      await o.page.getByText("Branding saved").waitFor();
      await o.page.screenshot({ path: path.join(dir!, `pwa-${label}-fallback.png`), fullPage: true });

      const b64 = await o.page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = c.height = 800;
        const g = c.getContext("2d")!;
        const grad = g.createLinearGradient(0, 0, 800, 800);
        grad.addColorStop(0, "#f6d365");
        grad.addColorStop(1, "#d4552f");
        g.fillStyle = grad;
        g.fillRect(0, 0, 800, 800);
        g.fillStyle = "#fff";
        g.font = "bold 420px sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("Σ", 400, 430);
        return c.toDataURL("image/png").split(",")[1];
      });
      await o.page.getByTestId("icon-input").setInputFiles({ name: "icon.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
      await o.page.getByTestId("icon-preview").waitFor();
      await o.page.waitForFunction(() => (document.querySelector("[data-testid=icon-preview]") as HTMLImageElement | null)?.naturalWidth === 180);
      await o.page.screenshot({ path: path.join(dir!, `pwa-${label}-icon.png`), fullPage: true });
      console.log(await o.page.evaluate(() => [...document.head.querySelectorAll("link,meta")].map((e) => e.outerHTML).filter((h) => /icon|manifest|apple|theme|viewport|mobile-web/.test(h)).join("\n")));
    } finally {
      await o.page.goto("/admin/settings");
      if (await o.page.getByRole("button", { name: "Remove icon" }).count()) await o.page.getByRole("button", { name: "Remove icon" }).click();
      await o.page.getByLabel("Site name").fill("Greek");
      await o.page.getByRole("button", { name: "Save branding" }).click();
      await o.page.getByText("Branding saved").waitFor();
      await o.context.close();
    }
  });
}
