import Link from "next/link";
import { notFound } from "next/navigation";
import { BoardShell } from "@/components/discussion/board-shell";
import { ThreadRow } from "@/components/discussion/thread-row";
import { listThreads, requireCaller } from "@/server/discussion";

export default async function ChannelPage({ params, searchParams }: PageProps<"/c/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(String(sp.page ?? "1"), 10) || 1);
  const caller = await requireCaller();
  const data = await listThreads(caller, slug, page);
  if (!data) notFound();
  const { channel, threads, pages } = data;
  const canPost = !channel.archived && (caller.isOfficer || channel.membersCanPost);
  return (
    <BoardShell caller={caller} activeSlug={channel.slug}>
      <div className="mb-3 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold">{channel.name}</h1>
          {channel.description && <p className="text-sm text-gray-600">{channel.description}</p>}
        </div>
        {canPost && (
          <Link href={`/c/${channel.slug}/new`} className="btn-primary">
            New thread
          </Link>
        )}
      </div>
      {sp.deleted === "1" && (
        <p className="mb-3 rounded bg-gray-100 px-3 py-2 text-sm text-gray-700" role="status">
          The thread was permanently deleted.
        </p>
      )}
      {channel.archived && (
        <p className="mb-3 rounded bg-gray-100 px-3 py-2 text-sm text-gray-700">
          This channel is archived: it is read-only and hidden from members. Restore it in Admin → Settings → Discussions.
        </p>
      )}
      {threads.length === 0 ? (
        <div className="card text-center text-gray-600">No threads yet.</div>
      ) : (
        <ul className="card divide-y divide-gray-100 !p-0">
          {threads.map((t) => (
            <ThreadRow key={t.id} t={t} />
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          {data.page > 1 ? (
            <Link className="btn-ghost" href={`/c/${channel.slug}?page=${data.page - 1}`}>
              Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-gray-500">
            Page {data.page} of {pages}
          </span>
          {data.page < pages ? (
            <Link className="btn-ghost" href={`/c/${channel.slug}?page=${data.page + 1}`}>
              Older
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </BoardShell>
  );
}
