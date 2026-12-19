
import { DISPLAY_MAX_EDGE, DISPLAY_QUALITY, THUMB_MAX_EDGE, THUMB_QUALITY, photoExtension } from "@/lib/photos";
import { dateToLocal, parseDateFromFilename, partsToLocal, type PhotoDateSource } from "@/lib/photo-date";

/** Browser-only image helpers for the upload flow: metadata, decoding, resizing. */

export type PhotoMeta = { takenAtLocal: string; source: PhotoDateSource; make: string | null; model: string | null };

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 60) || null : null);

/** Date from EXIF, else the filename, else the file's last-modified time. GPS is never read. */
export async function readPhotoMeta(file: File): Promise<PhotoMeta> {
  let make: string | null = null;
  let model: string | null = null;
  let exifDate: Date | null = null;
  try {
    const exifr = (await import("exifr")).default;
    const t = await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate", "Make", "Model", "Orientation"], gps: false, xmp: false, icc: false, iptc: false });
    make = clean(t?.Make);
    model = clean(t?.Model);
    for (const v of [t?.DateTimeOriginal, t?.CreateDate]) {
      if (v instanceof Date && !Number.isNaN(v.getTime()) && v.getFullYear() >= 1990 && v.getFullYear() <= new Date().getFullYear() + 1) {
        exifDate = v;
        break;
      }
    }
  } catch {
    // no EXIF (PNG, screenshots, stripped files): fall through to the filename
  }
  if (exifDate) return { takenAtLocal: dateToLocal(exifDate), source: "exif", make, model };
  const parts = parseDateFromFilename(file.name);
  if (parts) return { takenAtLocal: partsToLocal(parts), source: "filename", make, model };
  return { takenAtLocal: dateToLocal(new Date(file.lastModified || Date.now())), source: "modified", make, model };
}

const isHeic = (file: File) => /^(heic|heif)$/.test(photoExtension(file.name)) || /hei[cf]/i.test(file.type);

/** Decode with EXIF orientation applied; HEIC the browser cannot read is converted with heic2any (lazy-loaded). */
export async function decodeImage(file: Blob & { name?: string }): Promise<ImageBitmap> {
  const f = file as File;
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (first) {
    if (!isHeic(f)) throw new Error("This browser cannot read that image.", { cause: first });
  }
  try {
    const heic2any = (await import("heic2any")).default;
    const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.95 });
    return await createImageBitmap(Array.isArray(out) ? out[0] : out);
  } catch (e) {
    throw new Error("This HEIC photo could not be converted in your browser. Export it as JPEG and try again.", { cause: e });
  }
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/**
 * JPEG that fits in `maxEdge` x `maxEdge` (never upscaled). Large reductions halve repeatedly first,
 * which keeps detail much better than one big drawImage.
 */
export async function renderJpeg(
  src: ImageBitmap | HTMLCanvasElement,
  maxEdge: number,
  quality: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const sw = src.width;
  const sh = src.height;
  const scale = Math.min(1, maxEdge / Math.max(sw, sh));
  const tw = Math.max(1, Math.round(sw * scale));
  const th = Math.max(1, Math.round(sh * scale));
  let cur: CanvasImageSource = src;
  let cw = sw;
  let ch = sh;
  while (cw / 2 >= tw && ch / 2 >= th) {
    const nw = Math.max(tw, Math.floor(cw / 2));
    const nh = Math.max(th, Math.floor(ch / 2));
    const step = canvasOf(nw, nh);
    const sctx = step.getContext("2d");
    if (!sctx) throw new Error("Could not process the image in this browser.");
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(cur, 0, 0, cw, ch, 0, 0, nw, nh);
    cur = step;
    cw = nw;
    ch = nh;
  }
  const out = canvasOf(tw, th);
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Could not process the image in this browser.");
  ctx.fillStyle = "#ffffff"; // JPEG has no alpha
  ctx.fillRect(0, 0, tw, th);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cur, 0, 0, cw, ch, 0, 0, tw, th);
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/jpeg", quality));
  if (!blob) throw new Error("Could not process the image in this browser.");
  return { blob, width: tw, height: th };
}

export type Derived = {
  display: { blob: Blob; width: number; height: number };
  thumb: { blob: Blob; width: number; height: number };
};

/** The 2200px q0.90 display JPEG and the 600px q0.80 grid thumbnail (made from the display image, which is already oriented). */
export async function makeDerived(file: File): Promise<Derived> {
  const bmp = await decodeImage(file);
  try {
    const display = await renderJpeg(bmp, DISPLAY_MAX_EDGE, DISPLAY_QUALITY);
    const thumb = await renderJpeg(bmp, THUMB_MAX_EDGE, THUMB_QUALITY);
    return { display, thumb };
  } finally {
    bmp.close();
  }
}

/** Small preview image for the review grid, or null when the browser cannot decode the file (e.g. HEIC in Chrome). */
export async function makePreview(file: File): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const { blob } = await renderJpeg(bmp, 480, 0.7);
      return URL.createObjectURL(blob);
    } finally {
      bmp.close();
    }
  } catch {
    return null;
  }
}
