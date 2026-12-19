"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { TagPicker, type TagSuggestion } from "@/components/gallery/tag-picker";
import { Linkified } from "@/components/gallery/linkify";
import { DATE_SOURCE_LABEL, type PhotoDateSource } from "@/lib/photo-date";
import { MAX_COMMENT_LENGTH, MAX_TITLE_LENGTH, photoUrl, type GalleryItem } from "@/lib/photos";
import { tagSlug } from "@/lib/tags";
import { LocalTime } from "@/components/local-time";
import { NOTIFICATIONS_CHANGED } from "@/components/notification-bell";
import {
  addCommentAction,
  getPhotoDetailAction,
  removePhotoAction,
  setCommentHiddenAction,
  updatePhotoAction,
} from "@/app/(app)/gallery/actions";
import type { CommentView, PhotoDetail } from "@/server/photos";

/** `2019-04-12T15:30`, "EDT" -> "April 12, 2019 at 3:30 PM EDT" (the string is already club wall-clock time: no zone maths). */
function formatLocal(local: string, zone: string): string {
  const [d, t] = local.split("T");
  const date = new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)), Number(t.slice(0, 2)), Number(t.slice(3, 5))));
  const day = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(date);
  const time = new Intl.DateTimeFormat("en-US", { timeStyle: "short", timeZone: "UTC" }).format(date);
  return `${day} at ${time}${zone ? ` ${zone}` : ""}`;
}

const iconBtn = "grid size-11 place-items-center rounded-full bg-black/50 text-white hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-white";

export function Lightbox({
  items,
  index,
  photoId,
  hasMore,
  onClose,
  onNavigate,
  onLoadMore,
  onChanged,
  onRemoved,
  suggestions,
}: {
  items: GalleryItem[];
  index: number; // -1 when the photo is not in the loaded list (deep link)
  photoId: string;
  hasMore: boolean;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onLoadMore: () => Promise<GalleryItem[]>;
  onChanged: (p: PhotoDetail) => void;
  onRemoved: (id: string) => void;
  suggestions: TagSuggestion[];
}) {
  // keyed by photo id so a stale response for the previous photo is never shown
  const [loaded, setLoaded] = useState<{ id: string; detail: PhotoDetail | null } | null>(null);
  const detail = loaded?.id === photoId ? loaded.detail : null;
  const missing = loaded?.id === photoId && loaded.detail === null;
  const setDetail = (d: PhotoDetail) => setLoaded({ id: d.id, detail: d });
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);

  const prev = index > 0 ? items[index - 1] : null;
  const next = index >= 0 && index < items.length - 1 ? items[index + 1] : null;
  const canLoadMore = index === items.length - 1 && hasMore;

  useEffect(() => {
    let live = true;
    void getPhotoDetailAction(photoId).then(({ detail, markedRead }) => {
      if (markedRead) window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
      if (live) setLoaded({ id: photoId, detail });
    });
    return () => {
      live = false;
    };
  }, [photoId]);

  const goNext = useCallback(async () => {
    if (next) onNavigate(next.id);
    else if (canLoadMore) {
      const more = await onLoadMore();
      if (more[0]) onNavigate(more[0].id);
    }
  }, [next, canLoadMore, onNavigate, onLoadMore]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if (e.key === "Escape") onClose();
      else if (typing) return;
      else if (e.key === "ArrowLeft" && prev) onNavigate(prev.id);
      else if (e.key === "ArrowRight") void goNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, goNext, onClose, onNavigate]);

  useEffect(() => {
    const body = document.body;
    const before = body.style.overflow;
    body.style.overflow = "hidden";
    dialog.current?.focus();
    return () => {
      body.style.overflow = before;
    };
  }, []);

  // warm the neighbours' 2200px images
  useEffect(() => {
    for (const n of [prev, next]) if (n) new Image().src = photoUrl(n.id, "display");
  }, [prev, next]);

  const item = items.find((i) => i.id === photoId) ?? (detail ? { id: detail.id, width: detail.width, height: detail.height, title: detail.title } : null);

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={detail?.title || "Photo"}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-neutral-950 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] outline-none lg:flex-row"
      data-testid="lightbox"
    >
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-2 lg:p-6" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {item && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={photoId}
            src={photoUrl(photoId, "display")}
            alt={detail?.title || "Gallery photo"}
            width={item.width}
            height={item.height}
            className="max-h-full max-w-full object-contain"
            data-testid="lightbox-image"
          />
        )}
        {missing && <p className="text-white">This photo is no longer available.</p>}
        <button type="button" className={`${iconBtn} absolute left-3 top-3`} onClick={onClose} aria-label="Close (Esc)">
          <span aria-hidden className="text-2xl leading-none">×</span>
        </button>
        {prev && (
          <button type="button" className={`${iconBtn} absolute left-3 top-1/2 -translate-y-1/2`} onClick={() => onNavigate(prev.id)} aria-label="Previous photo">
            <span aria-hidden className="text-xl">‹</span>
          </button>
        )}
        {(next || canLoadMore) && (
          <button type="button" className={`${iconBtn} absolute right-3 top-1/2 -translate-y-1/2`} onClick={() => void goNext()} aria-label="Next photo">
            <span aria-hidden className="text-xl">›</span>
          </button>
        )}
      </div>

      <aside
        className={`flex shrink-0 flex-col rounded-t-2xl bg-white lg:h-full lg:w-[380px] lg:rounded-none ${expanded ? "h-[82%]" : "h-[46%]"}`}
        aria-label="Photo details"
      >
        <button type="button" className="mx-auto mt-1.5 block h-5 w-16 shrink-0 lg:hidden" onClick={() => setExpanded((v) => !v)} aria-label={expanded ? "Collapse details" : "Expand details"}>
          <span className="mx-auto block h-1 w-10 rounded-full bg-gray-300" />
        </button>
        {detail ? (
          <Panel
            key={detail.id}
            detail={detail}
            setDetail={(d) => {
              setDetail(d);
              onChanged(d);
            }}
            onRemoved={() => onRemoved(detail.id)}
            suggestions={suggestions}
          />
        ) : (
          <div className="p-5 text-sm text-gray-500">{missing ? "" : "Loading…"}</div>
        )}
      </aside>
    </div>
  );
}

function Panel({
  detail,
  setDetail,
  onRemoved,
  suggestions,
}: {
  detail: PhotoDetail;
  setDetail: (d: PhotoDetail) => void;
  onRemoved: () => void;
  suggestions: TagSuggestion[];
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ title: detail.title, takenAtLocal: detail.takenAtLocal, tags: detail.tags });
  const [comment, setComment] = useState("");
  const [comments, setComments] = useState<CommentView[]>(detail.comments);

  async function save() {
    setBusy(true);
    setError(null);
    const r = await updatePhotoAction(detail.id, draft);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.photo) setDetail({ ...r.photo, comments });
    setEditing(false);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    const r = await removePhotoAction(detail.id);
    if (!r.ok) {
      setBusy(false);
      return setError(r.error);
    }
    onRemoved();
  }

  async function post() {
    if (!comment.trim()) return;
    setBusy(true);
    setError(null);
    const r = await addCommentAction(detail.id, comment);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setComments(r.comments);
    setComment("");
  }

  async function hide(c: CommentView) {
    const r = await setCommentHiddenAction(detail.id, c.id, !c.hidden);
    if (r.ok) setComments(r.comments);
    else setError(r.error);
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-3 pt-2 lg:pt-5">
        {editing ? (
          <div className="space-y-3">
            <div>
              <label className="label" htmlFor="edit-title">Title</label>
              <input id="edit-title" className="input" maxLength={MAX_TITLE_LENGTH} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="edit-date">Date taken</label>
              <input id="edit-date" type="datetime-local" className="input" value={draft.takenAtLocal} onChange={(e) => e.target.value && setDraft({ ...draft, takenAtLocal: e.target.value })} />
            </div>
            <TagPicker value={draft.tags} onChange={(tags) => setDraft({ ...draft, tags })} suggestions={suggestions} />
            <div className="flex gap-2">
              <button type="button" className="btn-primary" disabled={busy} onClick={() => void save()}>Save</button>
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <>
            <div>
              <h2 className={`text-lg font-semibold leading-snug ${detail.title ? "" : "text-gray-400"}`} data-testid="lightbox-title">
                {detail.title || "Untitled"}
              </h2>
              <p className="mt-0.5 text-sm text-gray-700" data-testid="lightbox-date">{formatLocal(detail.takenAtLocal, detail.takenAtZone)}</p>
              <p className="text-xs text-gray-500">{DATE_SOURCE_LABEL[detail.takenAtSource as PhotoDateSource]}</p>
            </div>
            <Link href={`/members/${detail.uploaderId}`} className="flex items-center gap-2.5 rounded-md hover:bg-gray-50" data-testid="lightbox-uploader">
              <Avatar memberId={detail.uploaderId} name={detail.uploaderName} photoVersion={detail.uploaderPhotoVersion} size="md" />
              <span className="min-w-0 text-sm">
                <span className="block text-xs text-gray-500">Uploaded by</span>
                <span className="block truncate font-medium text-gray-900">{detail.uploaderName}</span>
              </span>
            </Link>
            {detail.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5" data-testid="lightbox-tags">
                {detail.tags.map((t) => (
                  <Link key={t} href={`/gallery?tags=${encodeURIComponent(tagSlug(t))}`} className="rounded-full bg-brand-primary-soft px-2.5 py-1 text-xs font-medium text-brand-primary hover:bg-brand-primary hover:text-white">
                    {t}
                  </Link>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <a href={photoUrl(detail.id, "original")} download className="btn-primary" data-testid="download-original">
                Download original
              </a>
              {detail.canEdit && (
                <button type="button" className="btn-ghost" onClick={() => { setDraft({ title: detail.title, takenAtLocal: detail.takenAtLocal, tags: detail.tags }); setEditing(true); }}>
                  Edit
                </button>
              )}
              {detail.canRemove && !confirmDelete && (
                <button type="button" className="btn-ghost !text-danger" onClick={() => setConfirmDelete(true)}>
                  {detail.canEdit ? "Delete photo" : "Remove photo"}
                </button>
              )}
            </div>
            {confirmDelete && (
              <div className="rounded-md border border-danger/40 bg-red-50 p-3 text-sm" role="alertdialog" aria-label="Confirm removal">
                <p className="mb-2">{detail.canEdit ? "Delete this photo for good? The original is removed too." : "Remove this member's photo from the gallery? This cannot be undone."}</p>
                <div className="flex gap-2">
                  <button type="button" className="btn-danger" disabled={busy} onClick={() => void remove()}>
                    {detail.canEdit ? "Yes, delete" : "Yes, remove"}
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
                </div>
              </div>
            )}
          </>
        )}

        <section aria-label="Comments" className="border-t border-gray-100 pt-3">
          <h3 className="mb-2 text-sm font-semibold">Comments{comments.length ? ` (${comments.filter((c) => !c.hidden).length})` : ""}</h3>
          {comments.length === 0 ? (
            <p className="text-sm text-gray-500">No comments yet.</p>
          ) : (
            <ul className="space-y-3" data-testid="comments">
              {comments.map((c) => (
                <li key={c.id} className={`flex gap-2.5 ${c.hidden ? "opacity-60" : ""}`} data-testid="comment">
                  <Avatar memberId={c.authorId} name={c.authorName} photoVersion={c.authorPhotoVersion} size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1 text-sm">
                    <p>
                      <Link href={`/members/${c.authorId}`} className="font-medium hover:underline">{c.authorName}</Link>{" "}
                      <LocalTime at={c.createdAt} mode="relative" className="text-xs text-gray-500" />
                      {c.hidden && <span className="badge ml-1.5">hidden</span>}
                    </p>
                    <p className="whitespace-pre-wrap break-words text-gray-800"><Linkified text={c.body} /></p>
                    {detail.viewerIsOfficer && (
                      <button type="button" className="text-xs text-gray-500 hover:underline" onClick={() => void hide(c)}>
                        {c.hidden ? "Unhide" : "Hide"}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <form
        className="shrink-0 space-y-1.5 border-t border-gray-200 bg-white p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void post();
        }}
      >
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <div className="flex items-end gap-2">
          <textarea
            className="input !min-h-10 resize-none"
            rows={2}
            maxLength={MAX_COMMENT_LENGTH}
            placeholder="Add a comment…"
            aria-label="Add a comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void post();
              }
            }}
          />
          <button type="submit" className="btn-primary" disabled={busy || !comment.trim()}>Post</button>
        </div>
      </form>
    </>
  );
}
