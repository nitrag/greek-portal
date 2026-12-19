"use client";

import { useEffect, useRef, useState } from "react";
import { createUploadSlotsAction } from "@/app/(app)/(board)/actions";
import {
  ACCEPT_ATTR,
  effectiveMime,
  formatBytes,
  MAX_FILES_PER_POST,
  validateFile,
  type AttachmentView,
} from "@/lib/attachments";
import { FileIcon } from "./attachments";

type Item = {
  key: string;
  file: File;
  status: "uploading" | "done" | "error";
  progress: number;
  id?: string;
  error?: string;
  xhr?: XMLHttpRequest;
};

const PARALLEL_UPLOADS = 3;

function putFile(url: string, file: File, mime: string, onProgress: (pct: number) => void, onXhr: (x: XMLHttpRequest) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    onXhr(xhr);
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", mime);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection."));
    xhr.onabort = () => reject(new Error("cancelled"));
    xhr.send(file);
  });
}

/**
 * "Attach files" button + drop zone. Uploads go straight to storage via presigned URLs and the
 * resulting ids are submitted with the form as `attachmentId` (new) / `removeAttachmentId` (existing, edit mode).
 */
export function AttachmentField({
  existing = [],
  onBusyChange,
}: {
  existing?: AttachmentView[];
  onBusyChange?: (busy: boolean) => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dropped = useRef(new Set<string>());

  const kept = existing.filter((e) => !removed.includes(e.id));
  const live = items.filter((i) => i.status !== "error");
  const total = kept.length + live.length;
  const busy = items.some((i) => i.status === "uploading");
  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);

  const patch = (key: string, p: Partial<Item>) => setItems((cur) => cur.map((i) => (i.key === key ? { ...i, ...p } : i)));

  async function add(list: FileList | File[]) {
    const incoming = Array.from(list);
    if (!incoming.length) return;
    const problems: string[] = [];
    const accepted: File[] = [];
    let room = MAX_FILES_PER_POST - total;
    for (const f of incoming) {
      const meta = { name: f.name, size: f.size, type: f.type };
      const err = validateFile(meta);
      if (err) problems.push(err);
      else if (room <= 0) problems.push(`${f.name}: you can attach at most ${MAX_FILES_PER_POST} files to a post.`);
      else {
        accepted.push(f);
        room--;
      }
    }
    setErrors(problems);
    if (!accepted.length) return;

    const fresh: Item[] = accepted.map((file) => ({ key: crypto.randomUUID(), file, status: "uploading", progress: 0 }));
    setItems((cur) => [...cur, ...fresh]);
    const fail = (it: Item, error: string) => patch(it.key, { status: "error", error });

    let res;
    try {
      res = await createUploadSlotsAction(
        accepted.map((f) => ({ name: f.name, size: f.size, type: effectiveMime({ name: f.name, size: f.size, type: f.type }) })),
        total,
      );
    } catch {
      fresh.forEach((it) => fail(it, "Could not start the upload."));
      return;
    }
    if (!res.ok) {
      fresh.forEach((it) => fail(it, res.error));
      setErrors((e) => [...e, res.error]);
      return;
    }

    let next = 0;
    const worker = async () => {
      while (next < fresh.length) {
        const n = next++;
        const it = fresh[n];
        const slot = res.slots[n];
        if (dropped.current.has(it.key)) continue; // removed before it started
        patch(it.key, { id: slot.id });
        try {
          await putFile(
            slot.url,
            it.file,
            slot.headers["Content-Type"],
            (progress) => patch(it.key, { progress }),
            (xhr) => patch(it.key, { xhr }),
          );
          patch(it.key, { status: "done", progress: 100, xhr: undefined });
        } catch (e) {
          if (e instanceof Error && e.message === "cancelled") continue;
          fail(it, e instanceof Error ? e.message : "Upload failed.");
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL_UPLOADS, fresh.length) }, worker));
  }

  function dropItem(it: Item) {
    dropped.current.add(it.key);
    it.xhr?.abort();
    setItems((cur) => cur.filter((x) => x.key !== it.key));
  }

  return (
    <div
      className={`rounded-md border border-dashed p-3 text-sm ${dragging ? "border-brand-primary bg-brand-primary-soft" : "border-gray-300"}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void add(e.dataTransfer.files);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost" onClick={() => input.current?.click()}>
          Attach files
        </button>
        <span className="text-xs text-gray-500">or drop files here</span>
        <span className="ml-auto text-xs text-gray-500" aria-live="polite">
          {total}/{MAX_FILES_PER_POST} files
        </span>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT_ATTR}
          aria-label="Choose files to attach"
          data-testid="attachment-input"
          className="hidden"
          onChange={(e) => {
            void add(e.target.files ?? []);
            e.target.value = "";
          }}
        />
      </div>

      {errors.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-danger" role="alert">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}

      {(kept.length > 0 || items.length > 0) && (
        <ul className="mt-2 space-y-1">
          {kept.map((a) => (
            <li key={a.id} className="flex items-center gap-2 rounded border border-gray-200 bg-white px-2 py-1">
              <FileIcon className="h-4 w-4 shrink-0 text-gray-500" />
              <span className="min-w-0 flex-1 truncate">{a.filename}</span>
              <span className="text-xs text-gray-500">{formatBytes(a.size)}</span>
              <button type="button" className="text-xs text-gray-500 hover:text-danger" aria-label={`Remove ${a.filename}`} onClick={() => setRemoved((r) => [...r, a.id])}>
                Remove
              </button>
            </li>
          ))}
          {items.map((it) => (
            <li key={it.key} className="rounded border border-gray-200 bg-white px-2 py-1">
              <div className="flex items-center gap-2">
                <FileIcon className="h-4 w-4 shrink-0 text-gray-500" />
                <span className="min-w-0 flex-1 truncate">{it.file.name}</span>
                <span className="text-xs text-gray-500">{formatBytes(it.file.size)}</span>
                <span className={`w-14 text-right text-xs ${it.status === "error" ? "text-danger" : "text-gray-500"}`}>
                  {it.status === "uploading" ? `${it.progress}%` : it.status === "done" ? "Ready" : "Failed"}
                </span>
                <button type="button" className="text-xs text-gray-500 hover:text-danger" aria-label={`Remove ${it.file.name}`} onClick={() => dropItem(it)}>
                  Remove
                </button>
              </div>
              {it.status === "uploading" && (
                <div className="mt-1 h-1 overflow-hidden rounded bg-gray-200">
                  <div className="h-full bg-brand-primary transition-all" style={{ width: `${it.progress}%` }} />
                </div>
              )}
              {it.status === "error" && it.error && <p className="mt-0.5 text-xs text-danger">{it.error}</p>}
            </li>
          ))}
        </ul>
      )}

      {items.map((it) => it.status === "done" && it.id && <input key={it.key} type="hidden" name="attachmentId" value={it.id} />)}
      {removed.map((id) => (
        <input key={id} type="hidden" name="removeAttachmentId" value={id} />
      ))}
    </div>
  );
}
