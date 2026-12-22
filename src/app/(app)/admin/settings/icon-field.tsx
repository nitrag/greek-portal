"use client";

import { useRef, useState } from "react";
import { ICON_MIN_PX, LOGO_TYPES, iconLetter, iconSrc, type IconSize } from "@/lib/branding";
import { confirmIconAction, removeIconAction, startIconUploadAction } from "./actions";

const MAX_ASPECT = 1.5;
const SIZES: Record<IconSize, number> = { "48": 48, "180": 180, "192": 192, "512": 512, maskable: 512 };

async function decode(file: File): Promise<{ src: CanvasImageSource; w: number; h: number; close: () => void }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error("decode"));
        i.src = url;
      });
      return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => {} };
    } catch {
      throw new Error("This browser cannot read that image. Try a PNG or JPEG.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function canvas(px: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Could not process the image in this browser.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return [c, ctx];
}

/** Center-crop to a square, then halve repeatedly toward the target so big photos stay sharp. */
function squareAt(img: { src: CanvasImageSource; w: number; h: number }, px: number): HTMLCanvasElement {
  const side = Math.min(img.w, img.h);
  let cur: CanvasImageSource = img.src;
  let sx = (img.w - side) / 2;
  let sy = (img.h - side) / 2;
  let cs = side;
  while (cs / 2 >= px) {
    const next = Math.max(px, Math.floor(cs / 2));
    const [c, ctx] = canvas(next);
    ctx.drawImage(cur, sx, sy, cs, cs, 0, 0, next, next);
    cur = c;
    sx = sy = 0;
    cs = next;
  }
  const [c, ctx] = canvas(px);
  ctx.drawImage(cur, sx, sy, cs, cs, 0, 0, px, px);
  return c;
}

const toPng = (c: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process the image in this browser."))), "image/png"));

/** Opaque PNGs: transparency is flattened onto white (iOS fills it with black). The maskable one sits on the brand color with a 10% margin. */
async function makeIcons(file: File, primary: string): Promise<Record<IconSize, Blob>> {
  const img = await decode(file);
  try {
    const short = Math.min(img.w, img.h);
    if (short < ICON_MIN_PX) throw new Error(`That image is ${img.w}×${img.h}. Use one that is at least ${ICON_MIN_PX}×${ICON_MIN_PX} pixels.`);
    if (Math.max(img.w, img.h) / short > MAX_ASPECT) throw new Error("Use a square image. Wide or tall images are cropped to the center, which is too much here.");
    const out = {} as Record<IconSize, Blob>;
    for (const size of ["48", "180", "192", "512"] as const) {
      const sq = squareAt(img, SIZES[size]);
      const [flat, ctx] = canvas(SIZES[size]);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, SIZES[size], SIZES[size]);
      ctx.drawImage(sq, 0, 0);
      out[size] = await toPng(flat);
    }
    const [m, mctx] = canvas(512);
    mctx.fillStyle = primary;
    mctx.fillRect(0, 0, 512, 512);
    mctx.drawImage(squareAt(img, 410), 51, 51);
    out.maskable = await toPng(m);
    return out;
  } finally {
    img.close();
  }
}

/** iOS-style rounded square (corner radius is about 22% of the side). */
function Tile({ size, version, letter, primary, testId }: { size: number; version: number | null; letter: string; primary: string; testId?: string }) {
  return (
    <span
      className="inline-flex items-center justify-center overflow-hidden bg-white shadow-sm ring-1 ring-black/10"
      style={{ width: size, height: size, borderRadius: size * 0.2237, background: version === null ? primary : undefined }}
    >
      {version !== null ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={iconSrc("180", version)} alt="" width={size} height={size} data-testid={testId} className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden className="font-bold leading-none text-white" style={{ fontSize: size * 0.56 }} data-testid={testId}>
          {letter}
        </span>
      )}
    </span>
  );
}

export function IconField({ siteName, primary, initialVersion }: { siteName: string; primary: string; initialVersion: number | null }) {
  const [version, setVersion] = useState<number | null>(initialVersion);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const name = siteName.trim() || "Greek";
  const letter = iconLetter(name);
  const brand = /^#[0-9a-fA-F]{6}$/.test(primary) ? primary : "#2F4B8A";

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!(file.type in LOGO_TYPES)) return setError("Use a PNG, JPEG or WebP image.");
    setBusy("upload");
    try {
      const blobs = await makeIcons(file, brand);
      const start = await startIconUploadAction(Object.fromEntries(Object.entries(blobs).map(([k, b]) => [k, b.size])));
      if (!start.ok) throw new Error(start.error);
      for (const [size, blob] of Object.entries(blobs) as [IconSize, Blob][]) {
        const slot = start.slots[size];
        const put = await fetch(slot.url, { method: "PUT", headers: slot.headers, body: blob });
        if (!put.ok) throw new Error(`Upload failed (${put.status}).`);
      }
      const done = await confirmIconAction(Object.fromEntries(Object.entries(start.slots).map(([k, s]) => [k, s.key])));
      if (!done.ok) throw new Error(done.error);
      setVersion(done.version);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function onRemove() {
    setError(null);
    setBusy("remove");
    try {
      await removeIconAction();
      setVersion(null);
    } catch {
      setError("Could not remove the icon.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2" data-testid="icon-field">
      <span className="label">App icon</span>
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex items-end gap-4">
          <div className="space-y-1 text-center">
            <Tile size={96} version={version} letter={letter} primary={brand} testId="icon-preview" />
            <p className="text-xs text-gray-500">Icon</p>
          </div>
          <div className="w-36 space-y-1 text-center" aria-label="Home screen preview">
            <div className="rounded-2xl bg-gradient-to-b from-sky-200 to-indigo-300 px-3 pb-2 pt-4" data-testid="icon-homescreen">
              <div className="flex flex-col items-center gap-1">
                <Tile size={56} version={version} letter={letter} primary={brand} />
                <span className="max-w-full truncate text-[11px] font-medium text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.45)]">{name}</span>
              </div>
            </div>
            <p className="text-xs text-gray-500">Home screen</p>
          </div>
        </div>
        <div className="min-w-[14rem] flex-1 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" disabled={busy !== null} onClick={() => input.current?.click()}>
              {busy === "upload" ? "Uploading…" : version !== null ? "Change icon" : "Upload icon"}
            </button>
            {version !== null && (
              <button type="button" className="btn-ghost" disabled={busy !== null} onClick={onRemove}>
                {busy === "remove" ? "Removing…" : "Remove icon"}
              </button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            aria-label="App icon file"
            data-testid="icon-input"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <p className="text-xs text-gray-500">
            Used when members add the site to their home screen. PNG, JPEG or WebP, at least {ICON_MIN_PX}×{ICON_MIN_PX} pixels and roughly square (it is cropped to the center).
            Transparency becomes white. Applied as soon as it uploads.
          </p>
          {version === null && <p className="text-xs text-gray-500">No icon uploaded: a letter on your primary color is used.</p>}
        </div>
      </div>
      {error && (
        <p className="text-sm text-danger" role="alert" data-testid="icon-error">
          {error}
        </p>
      )}
    </div>
  );
}
