import { requireOfficer } from "@/server/authz";
import { listChannelsForAdmin } from "@/server/discussion";
import { ChannelEditor, ChannelRowActions, NewChannelForm } from "./channel-forms";

export const metadata = { title: "Discussions" };

export default async function DiscussionSettingsPage() {
  await requireOfficer();
  const channels = await listChannelsForAdmin();
  const open = channels.filter((c) => !c.archived);
  const archived = channels.filter((c) => c.archived);

  const row = (c: (typeof channels)[number], i: number, group: typeof channels) => (
    <li key={c.id} className="card space-y-2" data-testid={`channel-${c.slug}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{c.name}</h3>
          <p className="text-xs text-gray-500">
            /c/{c.slug} · {c.threadCount} {c.threadCount === 1 ? "thread" : "threads"}
          </p>
          {c.description && <p className="mt-1 text-sm text-gray-600">{c.description}</p>}
          <div className="mt-1 flex flex-wrap gap-1">
            {c.visibility === "officers" && <span className="badge">Officers only</span>}
            {!c.membersCanPost && <span className="badge">Only officers start threads</span>}
            {c.archived && <span className="badge">Archived</span>}
          </div>
        </div>
        <ChannelRowActions
          id={c.id}
          name={c.name}
          archived={c.archived}
          canMoveUp={i > 0}
          canMoveDown={i < group.length - 1}
          canDelete={c.threadCount === 0}
        />
      </div>
      <ChannelEditor channel={c} />
    </li>
  );

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h2 className="font-semibold">Channels</h2>
          <p className="text-sm text-gray-600">
            The channels on the discussion board, in sidebar order. Archiving a channel takes it out of the sidebar, hides
            it from members and makes its threads read-only; officers can still open it, and restoring brings it back as
            it was. Only a channel without threads can be deleted.
          </p>
        </div>
        <ul className="space-y-3">{open.map((c, i) => row(c, i, open))}</ul>
      </section>

      {archived.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Archived</h2>
          <ul className="space-y-3">{archived.map((c, i) => row(c, i, archived))}</ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-semibold">New channel</h2>
        <NewChannelForm />
      </section>
    </div>
  );
}
