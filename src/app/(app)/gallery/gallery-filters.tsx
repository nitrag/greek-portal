"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { galleryHref, type GalleryFilters } from "@/lib/photos";
import type { Facets } from "@/server/photos";

const chip = (on: boolean) =>
  `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
    on ? "border-brand-primary bg-brand-primary text-white" : "border-gray-300 bg-white text-gray-700 hover:border-brand-primary hover:text-brand-primary"
  }`;

/** Sidebar on desktop, a drawer behind a "Filters" button on mobile. All state lives in the URL. */
export function GalleryFilterPanel({ filters, facets, meId, children }: { filters: GalleryFilters; facets: Facets; meId: string; children: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const active = filters.tags.length + (filters.year ? 1 : 0) + (filters.by ? 1 : 0);
  const withTags = (tags: string[]) => galleryHref({ ...filters, tags });
  const mine = filters.by === meId;

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
      <button type="button" className="btn-ghost self-start lg:hidden" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="gallery-filters">
        Filters{active ? ` (${active})` : ""}
      </button>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        id="gallery-filters"
        aria-label="Gallery filters"
        className={`${open ? "fixed inset-y-0 left-0 z-40 block w-[85%] max-w-sm overflow-y-auto bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pt-[calc(1rem+env(safe-area-inset-top))] shadow-xl" : "hidden"} space-y-5 lg:static lg:block lg:w-56 lg:shrink-0 lg:overflow-visible lg:bg-transparent lg:p-0 lg:shadow-none`}
      >
        <div className="flex items-center justify-between lg:hidden">
          <h2 className="text-lg font-semibold">Filters</h2>
          <button type="button" className="btn-ghost !px-3 !py-1.5" onClick={() => setOpen(false)}>
            Done
          </button>
        </div>

        <Link href={galleryHref({ ...filters, by: mine ? null : meId })} className={chip(mine)} aria-pressed={mine} onClick={() => setOpen(false)}>
          My photos
        </Link>

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Tags</h3>
          <div className="flex flex-wrap gap-1.5" data-testid="tag-filters">
            {facets.tags.map((t) => {
              const on = filters.tags.includes(t.slug);
              return (
                <Link
                  key={t.slug}
                  href={withTags(on ? filters.tags.filter((s) => s !== t.slug) : [...filters.tags, t.slug])}
                  className={chip(on)}
                  aria-pressed={on}
                  onClick={() => setOpen(false)}
                >
                  {t.name}
                  <span className={on ? "text-white/80" : "text-gray-500"}>{t.count}</span>
                </Link>
              );
            })}
          </div>
          {filters.tags.length > 1 && <p className="mt-1.5 text-xs text-gray-500">Showing photos with all selected tags.</p>}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Year</h3>
          {facets.years.length === 0 ? (
            <p className="text-sm text-gray-500">No photos here.</p>
          ) : (
            <ul className="space-y-0.5 text-sm" data-testid="year-filters">
              {facets.years.map((y) => {
                const on = filters.year === y.year;
                return (
                  <li key={y.year}>
                    <Link
                      href={galleryHref({ ...filters, year: on ? null : y.year })}
                      aria-current={on ? "true" : undefined}
                      onClick={() => setOpen(false)}
                      className={`flex items-center justify-between rounded-md px-2 py-1 ${on ? "bg-brand-primary-soft font-semibold text-brand-primary" : "text-gray-700 hover:bg-gray-100"}`}
                    >
                      <span>{y.year}</span>
                      <span className="text-xs text-gray-500">{y.count}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <label htmlFor="uploader-filter" className="mb-2 block text-xs font-semibold uppercase tracking-wide text-gray-500">
            Uploaded by
          </label>
          <select
            id="uploader-filter"
            className="input"
            value={filters.by ?? ""}
            onChange={(e) => {
              setOpen(false);
              router.push(galleryHref({ ...filters, by: e.target.value || null }));
            }}
          >
            <option value="">Everyone</option>
            {facets.uploaders.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.count})
              </option>
            ))}
            {filters.by && !facets.uploaders.some((u) => u.id === filters.by) && <option value={filters.by}>Selected member (0)</option>}
          </select>
        </section>

        {active > 0 && (
          <Link href={galleryHref({ tags: [], year: null, by: null, sort: filters.sort })} className="block text-sm text-brand-primary hover:underline" onClick={() => setOpen(false)}>
            Clear all filters
          </Link>
        )}
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
