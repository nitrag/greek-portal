"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lightbox } from "@/components/gallery/lightbox";
import type { TagSuggestion } from "@/components/gallery/tag-picker";
import { galleryHref, photoUrl, type GalleryFilters, type GalleryItem } from "@/lib/photos";
import type { PhotoDetail } from "@/server/photos";
import { loadMorePhotosAction } from "./actions";

function monthKey(iso: string, tz: string): { key: string; label: string } {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "numeric", timeZone: tz }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")!.value;
  const m = parts.find((p) => p.type === "month")!.value.padStart(2, "0");
  return { key: `${y}-${m}`, label: new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", timeZone: tz }).format(d) };
}

export function GalleryGrid({
  initialItems,
  initialCursor,
  filters,
  tz,
  initialPhotoId,
  suggestions,
  uploaderNames,
}: {
  initialItems: GalleryItem[];
  initialCursor: string | null;
  filters: GalleryFilters;
  tz: string;
  initialPhotoId: string | null;
  suggestions: TagSuggestion[];
  uploaderNames: Record<string, string>;
}) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(initialPhotoId);
  const pushed = useRef(false); // we added a history entry when opening
  const itemsRef = useRef(items);
  const cursorRef = useRef(cursor);
  useEffect(() => {
    itemsRef.current = items;
    cursorRef.current = cursor;
  }, [items, cursor]);

  const loadMore = useCallback(async (): Promise<GalleryItem[]> => {
    if (!cursorRef.current) return [];
    setLoading(true);
    try {
      const page = await loadMorePhotosAction(filters, cursorRef.current);
      const seen = new Set(itemsRef.current.map((i) => i.id));
      const fresh = page.items.filter((i) => !seen.has(i.id));
      setItems((cur) => [...cur, ...fresh]);
      setCursor(page.nextCursor);
      return fresh;
    } finally {
      setLoading(false);
    }
  }, [filters]);

  // URL <-> lightbox: ?photo=<id> is shareable; back/forward move through opened photos
  useEffect(() => {
    const sync = () => setOpenId(new URLSearchParams(window.location.search).get("photo"));
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const open = useCallback(
    (id: string) => {
      const href = galleryHref(filters, { photo: id });
      if (openId === null && !pushed.current) {
        window.history.pushState(null, "", href);
        pushed.current = true;
      } else window.history.replaceState(null, "", href);
      setOpenId(id);
    },
    [filters, openId],
  );

  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back(); // popstate closes it
      setOpenId(null);
    } else {
      window.history.replaceState(null, "", galleryHref(filters));
      setOpenId(null);
    }
  }, [filters]);

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: GalleryItem[] }[] = [];
    for (const it of items) {
      const m = monthKey(it.takenAt, tz);
      const last = out[out.length - 1];
      if (last?.key === m.key) last.items.push(it);
      else out.push({ ...m, items: [it] });
    }
    return out;
  }, [items, tz]);

  const index = openId ? items.findIndex((i) => i.id === openId) : -1;

  const onChanged = (p: PhotoDetail) =>
    setItems((cur) => cur.map((i) => (i.id === p.id ? { ...i, title: p.title, takenAt: p.takenAt } : i)));
  const onRemoved = (id: string) => {
    const i = itemsRef.current.findIndex((x) => x.id === id);
    const neighbour = itemsRef.current[i + 1] ?? itemsRef.current[i - 1];
    setItems((cur) => cur.filter((x) => x.id !== id));
    if (neighbour) open(neighbour.id);
    else close();
  };

  return (
    <div>
      {groups.map((g) => (
        <section key={g.key} className="mb-6" aria-label={g.label}>
          <h2 className="sticky top-[calc(3.4rem+env(safe-area-inset-top))] z-[5] -mx-1 mb-2 bg-surface/95 px-1 py-1 text-sm font-semibold text-gray-700 backdrop-blur" data-testid="month-heading">
            {g.label}
          </h2>
          <div className="flex flex-wrap gap-1.5" data-testid="photo-grid">
            {g.items.map((it) => {
              const ar = it.width / it.height;
              return (
                <Link
                  key={it.id}
                  href={galleryHref(filters, { photo: it.id })}
                  scroll={false}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    open(it.id);
                  }}
                  className="group relative block overflow-hidden rounded-md bg-gray-200 [--row-h:120px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:[--row-h:170px]"
                  style={{
                    width: `calc(var(--row-h) * ${ar.toFixed(4)})`,
                    // rows stretch to the full width, but a short last row never blows a photo up past 1.4x
                    maxWidth: `calc(var(--row-h) * ${(ar * 1.4).toFixed(4)})`,
                    flexGrow: Math.round(ar * 100),
                  }}
                  data-testid="photo-tile"
                  data-photo-id={it.id}
                  aria-label={it.title || "Open photo"}
                >
                  <i className="block" style={{ paddingBottom: `${(100 / ar).toFixed(3)}%` }} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoUrl(it.id, "thumb")}
                    alt={it.title || "Gallery photo"}
                    width={it.width}
                    height={it.height}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-6 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    <span className="block truncate font-medium">{it.title || "Untitled"}</span>
                    <span className="block truncate text-white/80">{uploaderNames[it.uploaderId]}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      {cursor && (
        <div className="flex justify-center py-4">
          <button type="button" className="btn-ghost" disabled={loading} onClick={() => void loadMore()}>
            {loading ? "Loading…" : "Load more"}
          </button>
        </div>
      )}
      {openId && (
        <Lightbox
          items={items}
          index={index}
          photoId={openId}
          hasMore={cursor !== null}
          onClose={close}
          onNavigate={open}
          onLoadMore={loadMore}
          onChanged={onChanged}
          onRemoved={onRemoved}
          suggestions={suggestions}
        />
      )}
    </div>
  );
}
