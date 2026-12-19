import { BoardShell } from "@/components/discussion/board-shell";
import { ThreadRow } from "@/components/discussion/thread-row";
import { recentActivity, requireCaller } from "@/server/discussion";

export const metadata = { title: "Discussion" };

export default async function HomePage() {
  const caller = await requireCaller();
  const threads = await recentActivity(caller);
  return (
    <BoardShell caller={caller}>
      <h1 className="mb-3 text-xl font-semibold">Recent activity</h1>
      {threads.length === 0 ? (
        <div className="card text-center text-gray-600">Nothing here yet. Pick a channel to start a conversation.</div>
      ) : (
        <ul className="card divide-y divide-gray-100 !p-0">
          {threads.map((t) => (
            <ThreadRow key={t.id} t={t} showChannel />
          ))}
        </ul>
      )}
    </BoardShell>
  );
}
