import Link from "next/link";
import { notFound } from "next/navigation";
import { appTz, dayKey, timeKey } from "@/lib/calendar";
import { redirect } from "next/navigation";
import { isOfficer, requireMember } from "@/server/authz";
import { getEvent } from "@/server/events";
import { requireFeature } from "@/server/features";
import { EventForm } from "../../event-form";

export const metadata = { title: "Edit event" };

export default async function EditEventPage({ params }: PageProps<"/calendar/[id]/edit">) {
  const o = await requireMember();
  await requireFeature("calendar");
  if (!isOfficer(o)) redirect("/");
  const { id } = await params;
  const e = await getEvent({ memberId: o.member.id, isOfficer: true }, id);
  if (!e) notFound();
  const tz = appTz();
  const sameInstant = e.endsAt.getTime() === e.startsAt.getTime();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold">Edit event</h1>
        <Link href={`/calendar/${e.id}`} className="text-sm text-brand-primary hover:underline">
          Back to event
        </Link>
      </div>
      <EventForm
        tz={tz}
        cancelHref={`/calendar/${e.id}`}
        initial={{
          id: e.id,
          title: e.title,
          allDay: e.allDay,
          startDate: dayKey(e.startsAt, tz),
          startTime: e.allDay ? "" : timeKey(e.startsAt, tz),
          endDate: dayKey(e.endsAt, tz),
          endTime: e.allDay || sameInstant ? "" : timeKey(e.endsAt, tz),
          locationText: e.locationText ?? "",
          url: e.url ?? "",
          description: e.description,
          visibility: e.visibility,
        }}
      />
    </div>
  );
}
