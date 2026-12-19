import { formatBytes, isDisplayableImage, type AttachmentView } from "@/lib/attachments";

export function FileIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </svg>
  );
}

const href = (id: string) => `/api/attachments/${id}`;

/** Files on a post: image thumbnails in a grid, everything else as a list. */
export function AttachmentList({ attachments }: { attachments: AttachmentView[] }) {
  if (!attachments.length) return null;
  const images = attachments.filter((a) => isDisplayableImage(a.mimeType));
  const files = attachments.filter((a) => !isDisplayableImage(a.mimeType));
  return (
    <div className="mt-3 space-y-2" data-testid="attachments">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((a) => (
            <a key={a.id} href={href(a.id)} target="_blank" rel="noopener noreferrer" title={`${a.filename} (${formatBytes(a.size)})`} className="block overflow-hidden rounded-md border border-gray-200 bg-gray-50">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, redirected to a presigned URL */}
              <img src={href(a.id)} alt={a.filename} loading="lazy" className="h-28 w-28 object-cover sm:h-32 sm:w-32" />
            </a>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((a) => (
            <li key={a.id}>
              <a href={href(a.id)} className="inline-flex max-w-full items-center gap-2 rounded-md border border-gray-200 px-2 py-1 text-sm hover:bg-gray-50">
                <FileIcon className="h-4 w-4 shrink-0 text-gray-500" />
                <span className="truncate text-brand-primary">{a.filename}</span>
                <span className="shrink-0 text-xs text-gray-500">{formatBytes(a.size)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
