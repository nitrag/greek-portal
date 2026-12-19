"use client";

import { useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { AVATAR_JPEG_QUALITY, AVATAR_MAX_BYTES, AVATAR_SIZE_PX } from "@/lib/avatar";
import { confirmAvatarAction, removeAvatarAction, startAvatarUploadAction } from "./actions";

/** Decode any browser-readable image, center-crop to a square and resize to 512x512 JPEG. */
async function toAvatarBlob(file: File): Promise<Blob> {
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      source = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("decode"));
        img.src = url;
      });
    } catch {
      throw new Error("This browser cannot read that image. Try a JPEG or PNG.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const w = "naturalWidth" in source ? source.naturalWidth : source.width;
  const h = "naturalHeight" in source ? source.naturalHeight : source.height;
  if (!w || !h) throw new Error("This browser cannot read that image. Try a JPEG or PNG.");
  const side = Math.min(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = AVATAR_SIZE_PX;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process the image in this browser.");
  ctx.fillStyle = "#ffffff"; // JPEG has no alpha
  ctx.fillRect(0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);
  if ("close" in source) source.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", AVATAR_JPEG_QUALITY));
  if (!blob) throw new Error("Could not process the image in this browser.");
  if (blob.size > AVATAR_MAX_BYTES) throw new Error("The photo is still larger than 2 MB after resizing.");
  return blob;
}

export function PhotoField({ memberId, name, photoVersion: initial }: { memberId: string; name: string; photoVersion: number | null }) {
  const [version, setVersion] = useState<number | null>(initial);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy("upload");
    try {
      const blob = await toAvatarBlob(file);
      const start = await startAvatarUploadAction(blob.size);
      if (!start.ok) throw new Error(start.error);
      const put = await fetch(start.slot.url, { method: "PUT", headers: start.slot.headers, body: blob });
      if (!put.ok) throw new Error(`Upload failed (${put.status}).`);
      const done = await confirmAvatarAction(start.slot.key);
      if (!done.ok) throw new Error(done.error);
      setVersion(done.photoUpdatedAt);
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
      await removeAvatarAction();
      setVersion(null);
    } catch {
      setError("Could not remove the photo.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card flex flex-wrap items-center gap-4">
      <Avatar memberId={memberId} name={name} photoVersion={version} size="lg" />
      <div className="space-y-2">
        <h2 className="font-semibold">Profile photo</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost" disabled={busy !== null} onClick={() => input.current?.click()}>
            {busy === "upload" ? "Uploading…" : version ? "Change photo" : "Upload photo"}
          </button>
          {version && (
            <button type="button" className="btn-ghost" disabled={busy !== null} onClick={onRemove}>
              {busy === "remove" ? "Removing…" : "Remove"}
            </button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="hidden"
          aria-label="Photo file"
          data-testid="photo-input"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <p className="text-xs text-gray-500">Cropped to a square and resized automatically. JPEG, PNG, WebP or HEIC.</p>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
