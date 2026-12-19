"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { TagPicker, type TagSuggestion } from "@/components/gallery/tag-picker";
import { makeDerived, makePreview, readPhotoMeta } from "@/lib/photo-image";
import { DATE_SOURCE_LABEL, type PhotoDateSource } from "@/lib/photo-date";
import { MAX_BATCH, MAX_ORIGINAL_BYTES, originalMime, PHOTO_ACCEPT, validateOriginal } from "@/lib/photos";
import { formatBytes } from "@/lib/attachments";
import { normalizeTagList } from "@/lib/tags";
import { confirmPhotoUploadAction, startPhotoUploadAction } from "../actions";

type Status = "ready" | "working" | "done" | "error";
type Item = {
  key: string;
  file: File;
  preview: string | null;
  title: string;
  takenAtLocal: string;
  source: PhotoDateSource;
  make: string | null;
  model: string | null;
  tags: string[];
  status: Status;
  progress: number;
  note: string; // current step or error text
};

const CONCURRENCY = 3;
let seq = 0;

function put(url: string, headers: Record<string, string>, body: Blob, onProgress: (loaded: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error("Network error while uploading."));
    xhr.send(body);
  });
}

const badgeTone: Record<PhotoDateSource, string> = {
  exif: "bg-emerald-50 text-emerald-700",
  filename: "bg-sky-50 text-sky-700",
  modified: "bg-amber-50 text-amber-800",
  manual: "bg-gray-100 text-gray-700",
};

export function UploadClient({ suggestions }: { suggestions: TagSuggestion[] }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [batchTags, setBatchTags] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  // release preview object URLs on unmount
  useEffect(() => () => itemsRef.current.forEach((i) => i.preview && URL.revokeObjectURL(i.preview)), []);

  const patch = useCallback((key: string, p: Partial<Item>) => setItems((cur) => cur.map((i) => (i.key === key ? { ...i, ...p } : i))), []);

  async function addFiles(list: FileList | File[] | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const msgs: string[] = [];
    const room = MAX_BATCH - itemsRef.current.length;
    const accepted: File[] = [];
    for (const f of files) {
      const err = validateOriginal({ name: f.name, size: f.size, type: f.type });
      if (err) msgs.push(err.includes("larger") ? `${f.name}: larger than ${formatBytes(MAX_ORIGINAL_BYTES)}.` : err);
      else if (accepted.length >= room) {
        msgs.push(`Only ${MAX_BATCH} photos per batch: ${f.name} was skipped.`);
      } else accepted.push(f);
    }
    setNotice(msgs.length ? [...new Set(msgs)].slice(0, 4).join(" ") + (msgs.length > 4 ? ` (+${msgs.length - 4} more)` : "") : null);
    if (!accepted.length) return;
    const fresh: Item[] = await Promise.all(
      accepted.map(async (file) => {
        const [meta, preview] = await Promise.all([readPhotoMeta(file), makePreview(file)]);
        return {
          key: `f${++seq}`,
          file,
          preview,
          title: "",
          takenAtLocal: meta.takenAtLocal,
          source: meta.source,
          make: meta.make,
          model: meta.model,
          tags: [],
          status: "ready" as Status,
          progress: 0,
          note: "",
        };
      }),
    );
    setItems((cur) => [...cur, ...fresh].slice(0, MAX_BATCH));
    if (input.current) input.current.value = "";
  }

  function remove(key: string) {
    setItems((cur) => {
      const gone = cur.find((i) => i.key === key);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return cur.filter((i) => i.key !== key);
    });
  }

  async function uploadOne(item: Item): Promise<boolean> {
    const set = (p: Partial<Item>) => patch(item.key, p);
    try {
      set({ status: "working", progress: 0, note: "Resizing…" });
      const { display, thumb } = await makeDerived(item.file);
      const mime = originalMime({ name: item.file.name, size: item.file.size, type: item.file.type })!;
      const start = await startPhotoUploadAction({
        filename: item.file.name,
        size: item.file.size,
        type: mime,
        displaySize: display.blob.size,
        displayWidth: display.width,
        displayHeight: display.height,
        thumbSize: thumb.blob.size,
        title: item.title,
        takenAtLocal: item.takenAtLocal,
        source: item.source,
        cameraMake: item.make,
        cameraModel: item.model,
      });
      if (!start.ok) throw new Error(start.error);
      const total = item.file.size + display.blob.size + thumb.blob.size;
      const sent = [0, 0, 0];
      const report = (n: number) => (loaded: number) => {
        sent[n] = loaded;
        set({ progress: Math.min(0.99, (sent[0] + sent[1] + sent[2]) / total), note: "Uploading…" });
      };
      set({ note: "Uploading…" });
      const s = start.slots;
      await Promise.all([
        put(s.original.url, s.original.headers, item.file, report(0)),
        put(s.display.url, s.display.headers, display.blob, report(1)),
        put(s.thumb.url, s.thumb.headers, thumb.blob, report(2)),
      ]);
      const done = await confirmPhotoUploadAction(s.id, item.tags);
      if (!done.ok) throw new Error(done.error);
      set({ status: "done", progress: 1, note: "Uploaded" });
      return true;
    } catch (e) {
      set({ status: "error", progress: 0, note: e instanceof Error ? e.message : "Upload failed." });
      return false;
    }
  }

  async function run() {
    setRunning(true);
    const queue = itemsRef.current.filter((i) => i.status === "ready" || i.status === "error");
    let next = 0;
    let failures = 0;
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
        while (next < queue.length) if (!(await uploadOne(queue[next++]))) failures++;
      }),
    );
    setRunning(false);
    // earlier successes are already `done`; anything not in this run's queue was done before it
    if (!failures) router.push("/gallery");
  }

  const pending = items.filter((i) => i.status !== "done");
  const failed = items.filter((i) => i.status === "error").length;
  const doneCount = items.length - pending.length;

  if (!items.length) {
    return (
      <div className="space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void addFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
            dragging ? "border-brand-primary bg-brand-primary-soft" : "border-gray-300 bg-white"
          }`}
        >
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-brand-primary" aria-hidden>
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <path d="m21 15-5-5L5 21" />
          </svg>
          <p className="text-lg font-medium">Drag photos here</p>
          <p className="text-sm text-gray-600">
            or choose up to {MAX_BATCH} files at once (JPEG, PNG, WebP or HEIC, up to {MAX_ORIGINAL_BYTES / 1024 / 1024} MB each).
          </p>
          <button type="button" className="btn-primary" onClick={() => input.current?.click()}>
            Choose photos
          </button>
          <p className="max-w-md text-xs text-gray-500">
            You will review dates, titles and tags before anything is uploaded. Originals are kept for download; the gallery shows a
            resized copy.
          </p>
        </div>
        {notice && (
          <p className="text-sm text-danger" role="alert">
            {notice}
          </p>
        )}
        <input ref={input} type="file" multiple accept={PHOTO_ACCEPT} className="hidden" aria-label="Photo files" data-testid="gallery-input" onChange={(e) => void addFiles(e.target.files)} />
      </div>
    );
  }

  return (
    <div
      className="space-y-4 pb-24"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!running) void addFiles(e.dataTransfer.files);
      }}
    >
      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Apply tags to all {items.length} photos</h2>
          <div className="flex gap-2">
            <button type="button" className="btn-ghost !py-1.5" disabled={running || items.length >= MAX_BATCH} onClick={() => input.current?.click()}>
              Add more photos
            </button>
            <button
              type="button"
              className="btn-primary !py-1.5"
              disabled={running || !batchTags.length}
              onClick={() => {
                setItems((cur) => cur.map((i) => (i.status === "done" ? i : { ...i, tags: normalizeTagList([...i.tags, ...batchTags]) })));
                setBatchTags([]);
              }}
            >
              Apply to all
            </button>
          </div>
        </div>
        <TagPicker value={batchTags} onChange={setBatchTags} suggestions={suggestions} label="Tags for all photos" />
        {notice && (
          <p className="text-sm text-danger" role="alert">
            {notice}
          </p>
        )}
      </section>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="upload-cards">
        {items.map((it) => (
          <li key={it.key} className={`card flex flex-col gap-3 !p-3 ${it.status === "error" ? "!border-danger" : ""}`} data-testid="upload-card">
            <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-gray-100">
              {it.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.preview} alt={it.file.name} className="size-full object-cover" />
              ) : (
                <div className="flex size-full items-center justify-center p-3 text-center text-xs text-gray-500">No preview in this browser (it will be converted on upload)</div>
              )}
              {!running && it.status !== "done" && (
                <button type="button" onClick={() => remove(it.key)} aria-label={`Remove ${it.file.name}`} className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80">
                  ×
                </button>
              )}
              {it.status === "working" && (
                <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/20">
                  <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${Math.round(it.progress * 100)}%` }} />
                </div>
              )}
              {it.status === "done" && <div className="absolute inset-0 grid place-items-center bg-white/70 text-sm font-medium text-emerald-700">Uploaded</div>}
            </div>
            <p className="truncate text-xs text-gray-500" title={it.file.name}>
              {it.file.name} · {formatBytes(it.file.size)}
            </p>
            <div>
              <label className="label" htmlFor={`t-${it.key}`}>
                Title (optional)
              </label>
              <input id={`t-${it.key}`} className="input" maxLength={120} value={it.title} placeholder="Add a title" disabled={running} onChange={(e) => patch(it.key, { title: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor={`d-${it.key}`}>
                Date taken
              </label>
              <input
                id={`d-${it.key}`}
                type="datetime-local"
                className="input"
                value={it.takenAtLocal}
                disabled={running}
                onChange={(e) => e.target.value && patch(it.key, { takenAtLocal: e.target.value, source: "manual" })}
              />
              <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${badgeTone[it.source]}`} data-testid="date-source">
                {DATE_SOURCE_LABEL[it.source]}
              </span>
            </div>
            <TagPicker value={it.tags} onChange={(tags) => patch(it.key, { tags })} suggestions={suggestions} label={`Tags for ${it.file.name}`} />
            {it.status === "error" && (
              <p className="text-sm text-danger" role="alert">
                {it.note}
              </p>
            )}
            {it.status === "working" && <p className="text-xs text-gray-600">{it.note}</p>}
          </li>
        ))}
      </ul>
      <input ref={input} type="file" multiple accept={PHOTO_ACCEPT} className="hidden" aria-label="Photo files" data-testid="gallery-input" onChange={(e) => void addFiles(e.target.files)} />

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-gray-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-end gap-x-3 gap-y-2 px-4 py-3">
          <p className="min-w-[6rem] flex-1 text-sm text-gray-700" aria-live="polite">
            {running
              ? `Uploading… ${doneCount} of ${items.length} done`
              : failed
                ? `${failed} failed. Fix or remove them, then retry.`
                : `${pending.length} ready to upload`}
          </p>
          {!running && doneCount > 0 && (
            <Link href="/gallery" className="btn-ghost">
              View gallery
            </Link>
          )}
          {!running && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                items.forEach((i) => i.preview && URL.revokeObjectURL(i.preview));
                setItems([]);
              }}
            >
              Start over
            </button>
          )}
          <button type="button" className="btn-primary" disabled={running || !pending.length} onClick={() => void run()}>
            {running ? "Uploading…" : failed ? "Retry failed" : `Upload ${pending.length} photo${pending.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
