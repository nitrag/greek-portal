import Link from "next/link";
import { galleryHref, isUuid, parseFilters } from "@/lib/photos";
import { requireMember } from "@/server/authz";
import { requireFeature } from "@/server/features";
import { appTz, getFacets, listAllTags, listPhotos, uploaderNames } from "@/server/photos";
import { GalleryFilterPanel } from "./gallery-filters";
import { GalleryGrid } from "./gallery-grid";

export const metadata = { title: "Gallery" };

export default async function GalleryPage({ searchParams }: PageProps<"/gallery">) {
  const m = await requireMember();
  await requireFeature("gallery");
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const photoParam = Array.isArray(sp.photo) ? sp.photo[0] : sp.photo;

  const [page, facets, allTags] = await Promise.all([listPhotos(filters), getFacets(filters), listAllTags()]);
  const names = await uploaderNames([...new Set(page.items.map((i) => i.uploaderId))]);
  const filtered = filters.tags.length > 0 || filters.year !== null || filters.by !== null;
  const gridKey = galleryHref(filters);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold">Gallery</h1>
          <p className="text-sm text-gray-600" data-testid="gallery-count">
            {facets.total} photo{facets.total === 1 ? "" : "s"}
            {filtered ? " match" : ""}
          </p>
        </div>
        <nav aria-label="Sort order" className="inline-flex overflow-hidden rounded-md border border-gray-300 bg-white text-sm" data-testid="sort-toggle">
          {(["newest", "oldest"] as const).map((s) => (
            <Link
              key={s}
              href={galleryHref({ ...filters, sort: s })}
              aria-current={filters.sort === s ? "true" : undefined}
              className={`px-3 py-2 ${filters.sort === s ? "bg-brand-primary-soft font-medium text-brand-primary" : "text-gray-700 hover:bg-gray-50"}`}
            >
              {s === "newest" ? "Newest first" : "Oldest first"}
            </Link>
          ))}
        </nav>
        <Link href="/gallery/upload" className="btn-primary">
          Upload photos
        </Link>
      </div>

      <GalleryFilterPanel filters={filters} facets={facets} meId={m.member.id}>
        <div>
          {page.items.length === 0 ? (
            <div className="card flex flex-col items-center gap-3 py-14 text-center">
              <p className="text-lg font-medium">{filtered ? "No photos match these filters" : "No photos yet"}</p>
              <p className="max-w-sm text-sm text-gray-600">
                {filtered ? "Try removing a filter." : "Be the first to share a photo from the organization. Add dates, titles and tags as you upload."}
              </p>
              {filtered ? (
                <Link href={galleryHref({ tags: [], year: null, by: null, sort: filters.sort })} className="btn-ghost">
                  Clear filters
                </Link>
              ) : (
                <Link href="/gallery/upload" className="btn-primary">
                  Upload photos
                </Link>
              )}
            </div>
          ) : (
            <GalleryGrid
              key={gridKey}
              initialItems={page.items}
              initialCursor={page.nextCursor}
              filters={filters}
              tz={appTz()}
              initialPhotoId={isUuid(photoParam) ? photoParam.toLowerCase() : null}
              suggestions={allTags}
              uploaderNames={names}
            />
          )}
        </div>
      </GalleryFilterPanel>
    </div>
  );
}
