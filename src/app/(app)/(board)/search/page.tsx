import Link from "next/link";
import { BoardShell } from "@/components/discussion/board-shell";
import { ThreadBadges } from "@/components/discussion/thread-badges";
import { LocalTime } from "@/components/local-time";
import { appTz } from "@/lib/calendar";
import { requireCaller, SEARCH_MARK_END, SEARCH_MARK_START, searchContent } from "@/server/discussion";

export const metadata = { title: "Search" };

function Highlighted({ text }: { text: string }) {
  const parts = text.split(new RegExp(`(${SEARCH_MARK_START}[^${SEARCH_MARK_END}]*${SEARCH_MARK_END})`));
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith(SEARCH_MARK_START) ? (
          <mark key={i} className="rounded bg-yellow-100 px-0.5">
            {p.slice(1, -1)}
          </mark>
        ) : (
          p
        ),
      )}
    </>
  );
}

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const sp = await searchParams;
  const q = String(Array.isArray(sp.q) ? sp.q[0] : (sp.q ?? "")).trim();
  const caller = await requireCaller();
  const results = q ? await searchContent(caller, q) : [];
  return (
    <BoardShell caller={caller} hideSearch>
      <h1 className="mb-3 text-xl font-semibold">Search</h1>
      <form action="/search" className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} className="input" placeholder="Search thread titles and posts" />
        <button className="btn-primary">Search</button>
      </form>
      {q && <p className="mb-2 text-sm text-gray-600">{results.length} result{results.length === 1 ? "" : "s"} for “{q}”</p>}
      {q && results.length === 0 ? (
        <div className="card text-center text-gray-600">No matches.</div>
      ) : (
        <ul className="space-y-3">
          {results.map((r) => (
            <li key={r.id} className="card">
              <Link href={`/t/${r.id}`} className="flex flex-wrap items-center gap-2 font-medium text-gray-900 hover:text-brand-primary">
                <Highlighted text={r.title} />
                <ThreadBadges t={{ ...r, isOfficial: false, locked: false }} />
              </Link>
              {r.excerpt && (
                <p className="mt-1 text-sm text-gray-700">
                  <Highlighted text={r.excerpt} />
                </p>
              )}
              <p className="mt-1 text-xs text-gray-500">
                {r.channelName} · {r.authorName} · <LocalTime at={r.lastActivityAt} mode="relative" clubTz={appTz()} /> · {r.replyCount} {r.replyCount === 1 ? "reply" : "replies"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </BoardShell>
  );
}
