import Link from "next/link";
import { listChannels, unreadCounts, type Caller } from "@/server/discussion";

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
      <aside>
        <details className="card !p-2 md:hidden">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-2 py-1 text-sm font-medium">
            Channels <Unread n={total} />
            <span aria-hidden className="ml-auto text-gray-400">▾</span>
          </summary>
          <div className="mt-2">{list}</div>
        </details>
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
