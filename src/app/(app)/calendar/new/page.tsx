import Link from "next/link";
import { appTz } from "@/lib/calendar";
import { redirect } from "next/navigation";
import { isOfficer, requireMember } from "@/server/authz";
import { requireFeature } from "@/server/features";
import { EventForm } from "../event-form";

export const metadata = { title: "New event" };

export default async function NewEventPage() {
  const o = await requireMember();
  await requireFeature("calendar");
  if (!isOfficer(o)) redirect("/");
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold">New event</h1>
        <Link href="/calendar" className="text-sm text-brand-primary hover:underline">
          Back to calendar
        </Link>
      </div>
      <EventForm
        tz={appTz()}
        cancelHref="/calendar"
        initial={{ title: "", allDay: false, startDate: "", startTime: "", endDate: "", endTime: "", locationText: "", url: "", description: "", visibility: "all" }}
      />
    </div>
  );
}
