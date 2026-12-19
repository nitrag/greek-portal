"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/form-bits";
import { saveEventAction } from "./actions";

export type EventFormValues = {
  id?: string;
  title: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  locationText: string;
  url: string;
  description: string;
  visibility: "all" | "officers";
};

export function EventForm({ initial, cancelHref, tz }: { initial: EventFormValues; cancelHref: string; tz: string }) {
  const [state, action] = useActionState(saveEventAction, null);
  const [allDay, setAllDay] = useState(initial.allDay);
  const [startDate, setStartDate] = useState(initial.startDate);
  const [endDate, setEndDate] = useState(initial.endDate);

  return (
    <form action={action} className="card space-y-4">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div>
        <label htmlFor="title" className="label">
          Title
        </label>
        <input id="title" name="title" required maxLength={200} defaultValue={initial.title} className="input" />
      </div>

      <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
        <input type="checkbox" name="allDay" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="h-4 w-4 accent-brand-primary" />
        All-day event
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid grid-cols-2 gap-2">
          <div className={allDay ? "col-span-2" : ""}>
            <label htmlFor="startDate" className="label">
              Start date
            </label>
            <input
              id="startDate"
              name="startDate"
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (!endDate || endDate < e.target.value) setEndDate(e.target.value);
              }}
              className="input"
            />
          </div>
          {!allDay && (
            <div>
              <label htmlFor="startTime" className="label">
                Start time
              </label>
              <input id="startTime" name="startTime" type="time" required defaultValue={initial.startTime} className="input" />
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className={allDay ? "col-span-2" : ""}>
            <label htmlFor="endDate" className="label">
              End date
            </label>
            <input id="endDate" name="endDate" type="date" min={startDate || undefined} value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input" />
          </div>
          {!allDay && (
            <div>
              <label htmlFor="endTime" className="label">
                End time
              </label>
              <input id="endTime" name="endTime" type="time" defaultValue={initial.endTime} className="input" />
            </div>
          )}
        </div>
      </div>
      <p className="-mt-2 text-xs text-gray-500">Times are in {tz.replace(/_/g, " ")} time. {allDay ? "An all-day event on one day needs only a start date." : "Leave the end blank for no set end."}</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="locationText" className="label">
            Location <span className="font-normal text-gray-500">(optional)</span>
          </label>
          <input id="locationText" name="locationText" maxLength={300} defaultValue={initial.locationText} placeholder="Address or place name" className="input" />
        </div>
        <div>
          <label htmlFor="url" className="label">
            Link <span className="font-normal text-gray-500">(optional)</span>
          </label>
          <input id="url" name="url" type="url" maxLength={2000} defaultValue={initial.url} placeholder="https:// video call, tickets, RSVP" className="input" />
        </div>
      </div>

      <div>
        <label htmlFor="description" className="label">
          Description <span className="font-normal text-gray-500">(markdown supported)</span>
        </label>
        <textarea id="description" name="description" rows={7} maxLength={10000} defaultValue={initial.description} className="input" />
      </div>

      <div>
        <label htmlFor="visibility" className="label">
          Who can see it
        </label>
        <select id="visibility" name="visibility" defaultValue={initial.visibility} className="input sm:max-w-xs">
          <option value="all">Everyone</option>
          <option value="officers">Officers only</option>
        </select>
      </div>

      {state && !state.ok && (
        <p className="text-sm text-danger" role="alert">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <SubmitButton>{initial.id ? "Save changes" : "Create event"}</SubmitButton>
        <Link href={cancelHref} className="btn-ghost">
          Discard
        </Link>
      </div>
    </form>
  );
}
