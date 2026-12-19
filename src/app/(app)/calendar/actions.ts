"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { feedLinks } from "@/lib/calendar";
import { requireMember, requireOfficer } from "@/server/authz";
import { cancelEvent, createEvent, EventError, getOrCreateFeedToken, resetFeedToken, updateEvent } from "@/server/events";
import { requireFeature } from "@/server/features";

export type EventFormState = { ok: false; error: string } | null;

const baseUrl = () => (process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

function rawInput(f: FormData) {
  return {
    title: str(f, "title"),
    description: str(f, "description"),
    allDay: f.get("allDay") === "on",
    startDate: str(f, "startDate"),
    startTime: str(f, "startTime"),
    endDate: str(f, "endDate"),
    endTime: str(f, "endTime"),
    locationText: str(f, "locationText"),
    url: str(f, "url"),
    visibility: str(f, "visibility") === "officers" ? "officers" : "all",
  };
}

/** Create (no `id` field) or update an event, then go to its page. */
export async function saveEventAction(_prev: EventFormState, formData: FormData): Promise<EventFormState> {
  const o = await requireOfficer();
  await requireFeature("calendar");
  const id = str(formData, "id");
  let target: string;
  try {
    if (id) {
      await updateEvent(o, id, rawInput(formData));
      target = id;
    } else {
      target = await createEvent(o, rawInput(formData));
    }
  } catch (e) {
    if (e instanceof EventError) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath("/calendar");
  redirect(`/calendar/${target}`);
}

export async function cancelEventAction(formData: FormData): Promise<void> {
  const o = await requireOfficer();
  await requireFeature("calendar");
  const id = str(formData, "id");
  try {
    await cancelEvent(o, id);
  } catch (e) {
    if (!(e instanceof EventError)) throw e;
  }
  revalidatePath("/calendar");
  redirect(`/calendar/${id}`);
}

export type FeedLinksResult = { ok: true; https: string; webcal: string; google: string };

async function memberGuard() {
  const m = await requireMember();
  await requireFeature("calendar");
  return m;
}

export async function getFeedLinksAction(): Promise<FeedLinksResult> {
  const m = await memberGuard();
  return { ok: true, ...feedLinks(baseUrl(), await getOrCreateFeedToken(m.member.id)) };
}

export async function resetFeedLinksAction(): Promise<FeedLinksResult> {
  const m = await memberGuard();
  return { ok: true, ...feedLinks(baseUrl(), await resetFeedToken(m.member.id)) };
}
