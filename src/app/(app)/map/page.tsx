import Link from "next/link";
import { requireMember } from "@/server/authz";
import { requireFeature } from "@/server/features";
import { mapViewFromEnv } from "@/lib/map-view";
import { mapPins } from "@/server/map";
import { dismissMapNoticeAction } from "../actions";
import { MapLoader } from "./map-loader";

export const metadata = { title: "Member map" };

export default async function MapPage() {
  const m = await requireMember();
  await requireFeature("map");
  const pins = await mapPins({ memberId: m.member.id });
  const view = mapViewFromEnv();
  const notice =
    !m.member.mapNoticeSeenAt && m.member.showOnMap ? (
      <form
        action={dismissMapNoticeAction}
        className="flex flex-wrap items-center gap-3 border-b border-brand-primary/20 bg-brand-primary-soft px-3 py-2 text-sm"
      >
        <p className="flex-1 text-brand-primary-dark">
          You appear on the member map with an approximate location (about 1 km, never your exact address). You can
          change this any time in your{" "}
          <Link href="/profile" className="font-medium underline">
            profile
          </Link>
          .
        </p>
        <button className="btn-primary !py-1">Got it</button>
      </form>
    ) : null;
  // Imported records may be years old; nudge members who have never saved their own profile.
  const verify = !m.member.memberEditedAt ? (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm"
    >
      <p className="flex-1 text-amber-900">
        Please verify your contact information so other members can reach you and your map location is accurate.
      </p>
      <Link href="/profile" className="btn-primary !py-1">
        Review profile
      </Link>
    </div>
  ) : null;
  return (
    <MapLoader
      pins={pins}
      {...view}
      notice={
        verify || notice ? (
          <>
            {verify}
            {notice}
          </>
        ) : null
      }
    />
  );
}
