import Link from "next/link";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/discussion/markdown";
import { googleCalendarUrl, outlookLiveUrl } from "@/lib/calendar-links";
import { appTz, formatEventWhen, mapsSearchUrl } from "@/lib/calendar";
import { formatDateTime } from "@/lib/format";
import { isOfficer, requireMember } from "@/server/authz";
import { getEvent } from "@/server/events";
import { requireFeature } from "@/server/features";
import { markViewed } from "@/server/reads";
import { AddToCalendar } from "../add-to-calendar";
import { CancelEvent } from "../cancel-event";

const baseUrl = () => (process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");

export async function generateMetadata() {
  return { title: "Event" };
}

export default async function EventPage({ params }: PageProps<"/calendar/[id]">) {
  const m = await requireMember();
  await requireFeature("calendar");
  const { id } = await params;
  const officer = isOfficer(m);
  const e = await getEvent({ memberId: m.member.id, isOfficer: officer }, id);
  if (!e) notFound();
  await markViewed({ memberId: m.member.id }, "event", e.id);
  const tz = appTz();
  const base = baseUrl();
  const cancelled = !!e.cancelledAt;
  const links = { google: googleCalendarUrl(e, tz, base), outlookLive: outlookLiveUrl(e, tz, base), ics: `/api/calendar/events/${e.id}/ics` };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/calendar" className="text-sm text-brand-primary hover:underline">
        ← Back to calendar
      </Link>
      {cancelled && (
        <div role="status" className="rounded-md border border-danger/30 bg-red-50 px-4 py-3 text-sm text-danger">
          <strong>Cancelled.</strong> This event was cancelled{e.cancelledByName ? ` by ${e.cancelledByName}` : ""} on {formatDateTime(e.cancelledAt!)}.
        </div>
      )}
      <article className="card space-y-4">
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className={`text-2xl font-semibold ${cancelled ? "text-gray-500 line-through" : ""}`}>{e.title}</h1>
            {e.visibility === "officers" && <span className="badge bg-brand-accent/10 text-brand-accent-dark">Officers only</span>}
          </div>
          <p className="text-gray-800" data-testid="event-when">
            {formatEventWhen(e, tz)}
          </p>
        </header>

        <dl className="space-y-2 text-sm">
          {e.locationText && (
            <div className="flex gap-2">
              <dt className="w-20 shrink-0 text-gray-500">Where</dt>
              <dd>
                <a href={mapsSearchUrl(e.locationText)} target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
                  {e.locationText}
                </a>
              </dd>
            </div>
          )}
          {e.url && (
            <div className="flex gap-2">
              <dt className="w-20 shrink-0 text-gray-500">Link</dt>
              <dd className="min-w-0 break-all">
                <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-primary hover:underline">
                  {e.url}
                </a>
              </dd>
            </div>
          )}
        </dl>

        {e.description.trim() && <Markdown>{e.description}</Markdown>}

        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4">
          {!cancelled && <AddToCalendar links={links} />}
          {officer && (
            <>
              <Link href={`/calendar/${e.id}/edit`} className="btn-ghost">
                Edit
              </Link>
              {!cancelled && <CancelEvent id={e.id} />}
            </>
          )}
        </div>
        <p className="text-xs text-gray-500">Added by {e.createdByName}</p>
      </article>
    </div>
  );
}
