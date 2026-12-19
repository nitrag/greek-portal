import type { Page } from "@playwright/test";
import { withExif } from "../fixtures/exif-jpeg";

/** A generated JPEG (colourful gradient + label, no real photos), optionally with an EXIF date. */
export async function makeJpeg(
  page: Page,
  o: { w: number; h: number; hue: number; label: string; exifDate?: string },
): Promise<Buffer> {
  const b64 = await page.evaluate(({ w, h, hue, label }) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `hsl(${hue}, 70%, 55%)`);
    grad.addColorStop(1, `hsl(${(hue + 60) % 360}, 70%, 30%)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,0.25)";
    g.beginPath();
    g.arc(w * 0.7, h * 0.35, Math.min(w, h) * 0.22, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff";
    g.font = `bold ${Math.round(h / 8)}px sans-serif`;
    g.fillText(label, w * 0.06, h * 0.9);
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  }, o);
  const jpeg = Buffer.from(b64, "base64");
  return o.exifDate ? withExif(jpeg, { dateTimeOriginal: o.exifDate, make: "TestCam", model: "T-1000" }) : jpeg;
}

const MAILPIT = "http://localhost:8025/api/v1";

/** Wait for a Mailpit message to `to` containing `text`; returns its subject and body, or null on timeout. */
export async function findMail(to: string, text: string, waitMs = 8000): Promise<{ subject: string; body: string } | null> {
  const query = encodeURIComponent(`to:${to} "${text}"`);
  const until = Date.now() + waitMs;
  do {
    const list = await (await fetch(`${MAILPIT}/search?query=${query}&limit=5`)).json();
    const id: string | undefined = list.messages?.[0]?.ID;
    if (id) {
      const msg = await (await fetch(`${MAILPIT}/message/${id}`)).json();
      return { subject: msg.Subject as string, body: (msg.Text ?? "") as string };
    }
    await new Promise((r) => setTimeout(r, 300));
  } while (Date.now() < until);
  return null;
}
