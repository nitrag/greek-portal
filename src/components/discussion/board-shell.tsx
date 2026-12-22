import Link from "next/link";
import { listChannels, unreadCounts, type Caller } from "@/server/discussion";
import { RefreshOnBack } from "@/components/refresh-on-back";

function Unread({ n }: { n: number }) {
  if (!n) return null;
  return <span className="ml-auto rounded-full bg-brand-accent px-1.5 text-xs font-medium text-white">{n}</span>;
}

/** Channel sidebar (desktop) / collapsible list (mobile) around board pages. */
export async function BoardShell({
  caller,
  activeSlug,
  hideSearch = false,
  children,
}: {
  caller: Caller;
  activeSlug?: string;
  /** The search page renders its own, larger search form. */
  hideSearch?: boolean;
  children: React.ReactNode;
}) {
  const [channels, unread] = await Promise.all([listChannels(caller), unreadCounts(caller)]);
  const total = Object.values(unread).reduce((a, b) => a + b, 0);
  const item = (href: string, label: string, n: number, active: boolean) => (
    <Link
      key={href}
      href={href}
      className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm ${
        active ? "bg-brand-primary-soft font-medium text-brand-primary" : "text-gray-700 hover:bg-gray-100"
      }`}
    >
      {label}
      <Unread n={n} />
    </Link>
  );
  const list = (
    <nav className="flex flex-col gap-0.5">
      {item("/", "Recent activity", total, activeSlug === undefined)}
      {channels.map((c) => item(`/c/${c.slug}`, c.name, unread[c.id] ?? 0, activeSlug === c.slug))}
    </nav>
  );
  return (
    <div className="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
      {/* back/forward shows a saved copy: re-fetch so unread dots and counts are current */}
      <RefreshOnBack />
      <aside>
        {/* mobile: channels as pills that wrap, always visible; unread ones are bold with a red dot */}
        <nav aria-label="Channels" className="flex flex-wrap gap-2 md:hidden">
          {[{ href: "/", label: "Recent activity", n: total, active: activeSlug === undefined }, ...channels.map((c) => ({ href: `/c/${c.slug}`, label: c.name, n: unread[c.id] ?? 0, active: activeSlug === c.slug }))].map((p) => (
            <Link
              key={p.href}
              href={p.href}
              aria-current={p.active ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${
                p.active ? "border-brand-primary bg-brand-primary-soft text-brand-primary" : "border-gray-200 bg-white text-gray-700"
              } ${p.n > 0 ? "font-semibold" : "font-normal"}`}
            >
              {p.label}
              {p.n > 0 && (
                <span className="h-2 w-2 rounded-full bg-red-500" role="img" aria-label={`${p.n} unread`} title={`${p.n} unread`} />
              )}
            </Link>
          ))}
        </nav>
        <div className="sticky top-20 hidden md:block">
          <h2 className="mb-2 px-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Channels</h2>
          {list}
        </div>
      </aside>
      <div className="min-w-0">
        {!hideSearch && (
          <form action="/search" role="search" className="mb-4 flex justify-end">
            <input
              name="q"
              type="search"
              placeholder="Search discussions"
              aria-label="Search discussions"
              className="input !py-1.5 sm:max-w-64"
            />
          </form>
        )}
        {children}
      </div>
    </div>
  );
}
