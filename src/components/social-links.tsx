import { safeHref, SOCIAL_LABELS, SOCIAL_PLATFORMS, type SocialPlatform } from "@/lib/social";

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function Icon({ platform }: { platform: SocialPlatform }) {
  const p = { viewBox: "0 0 24 24", className: "size-5", "aria-hidden": true, focusable: false } as const;
  switch (platform) {
    case "facebook":
      return (
        <svg {...p}>
          <path fill="currentColor" d="M14 8.5V7c0-.7.3-1 1-1h2V3h-2.7C11.6 3 10.5 4.8 10.5 6.8V8.5H8v3h2.5V21h3.5v-9.5h2.6l.4-3z" />
        </svg>
      );
    case "instagram":
      return (
        <svg {...p}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="5" {...stroke} />
          <circle cx="12" cy="12" r="4" {...stroke} />
          <circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" />
        </svg>
      );
    case "x":
      return (
        <svg {...p}>
          <path fill="currentColor" d="M17.8 3h3l-6.6 7.5L22 21h-6.1l-4.8-6.2L5.6 21h-3l7-8L2.2 3h6.2l4.3 5.7L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...p}>
          <rect x="2.5" y="5.5" width="19" height="13" rx="4" {...stroke} />
          <path fill="currentColor" d="M10 9.2v5.6l4.8-2.8z" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...p}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" {...stroke} />
          <path d="M8 10.5V16M8 7.8v.1M12 16v-5.5M12 13c0-1.6.9-2.5 2.2-2.5S16 11.4 16 13v3" {...stroke} />
        </svg>
      );
    case "website":
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="8.5" {...stroke} />
          <path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5S9.7 5.9 12 3.5z" {...stroke} />
        </svg>
      );
  }
}

/** Row of small icon links. Only plain http(s) URLs are ever rendered. */
export function SocialLinks({ links }: { links: Partial<Record<SocialPlatform, string | null>> }) {
  const items = SOCIAL_PLATFORMS.flatMap((k) => {
    const href = safeHref(links[k]);
    return href ? [{ k, href }] : [];
  });
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-2" data-testid="social-links">
      {items.map(({ k, href }) => (
        <li key={k}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            aria-label={SOCIAL_LABELS[k]}
            title={SOCIAL_LABELS[k]}
            className="inline-flex size-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition-colors hover:border-brand-primary hover:text-brand-primary"
          >
            <Icon platform={k} />
          </a>
        </li>
      ))}
    </ul>
  );
}
