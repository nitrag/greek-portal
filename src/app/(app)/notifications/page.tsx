import Link from "next/link";
import { SubmitButton } from "@/components/form-bits";
import { LocalTime } from "@/components/local-time";
import { appTz } from "@/lib/calendar";
import { listNotifications, requireCaller } from "@/server/discussion";
import { markAllReadAction } from "../(board)/actions";

export const metadata = { title: "Notifications" };

const VERB: Record<string, string> = {
  mention: "mentioned you in",
  mention_all: "mentioned everyone in",
  reply: "replied in",
  watched_reply: "replied in",
  announcement: "posted an announcement:",
  new_thread: "started a new thread:",
  photo_comment: "commented on the photo",
  photo_upload: "added photos to the gallery",
  event: "added an event:",
  event_cancelled: "cancelled the event:",
};

type Item = Awaited<ReturnType<typeof listNotifications>>[number];

const hrefFor = (n: Item) =>
  n.eventId ? `/calendar/${n.eventId}` : n.photoId ? `/gallery?photo=${n.photoId}` : `/t/${n.threadId}${n.postId ? `#post-${n.postId}` : ""}`;

const targetFor = (n: Item) =>
  n.eventId ? n.eventTitle : n.kind === "photo_upload" ? null : n.photoId ? n.photoTitle || "in the gallery" : n.threadTitle;

export default async function NotificationsPage() {
  const caller = await requireCaller();
  const items = await listNotifications(caller);
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex items-center gap-3">
        <h1 className="flex-1 text-xl font-semibold">Notifications</h1>
        {unread > 0 && (
          <form action={markAllReadAction}>
            <SubmitButton className="btn-ghost">Mark all read</SubmitButton>
          </form>
        )}
      </div>
      {items.length === 0 ? (
        <div className="card text-center text-gray-600">You are all caught up.</div>
      ) : (
        <ul className="card divide-y divide-gray-100 !p-0">
          {items.map((n) => (
            <li key={n.id}>
              <Link
                href={hrefFor(n)}
                className="flex items-start gap-3 px-4 py-3 hover:bg-gray-50"
              >
                <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-brand-accent"}`} />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium">{n.actorName ?? "Someone"}</span> {VERB[n.kind] ?? "notified you about"}{" "}
                  <span className="font-medium">{targetFor(n)}</span>
                  <LocalTime at={n.createdAt} mode="relative" clubTz={appTz()} className="block text-xs text-gray-500" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
