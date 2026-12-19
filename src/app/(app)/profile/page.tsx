import { getMemberWithEmails, getNotificationPrefs } from "@/server/members";
import { vapidPublicKey } from "@/server/push";
import { PushSettings } from "@/components/push-settings";
import { isFeatureEnabled } from "@/server/features";
import { requireMember } from "@/server/authz";
import Link from "next/link";
import { LastUpdated } from "@/components/last-updated";
import { labelForRole } from "@/lib/format";
import { PhotoField } from "./photo-field";
import { ProfileForm } from "./profile-form";

// Saving an address change geocodes it in the background (after()).
export const maxDuration = 60;

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const m = await requireMember();
  const [data, prefs] = await Promise.all([getMemberWithEmails(m.member.id), getNotificationPrefs(m.member.id)]);
  const mapEnabled = await isFeatureEnabled("map");
  const a = data!.member;
  const s = (v: string | null) => v ?? "";
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {a.firstName} {a.lastName}
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          {a.joinedOn && <>Class year {a.joinedOn.slice(0, 4)} · </>}
          {labelForRole(a.role)}
          {a.title && <> · {a.title}</>}
        </p>
        <p className="mt-1 text-sm text-gray-500">Emails on file: {data!.emails.map((e) => e.email).join(", ") || "none"}</p>
        <p className="mt-1 text-xs text-gray-500">
          <LastUpdated at={a.updatedAt} by={data!.updatedBy} viewerId={a.id} />
        </p>
        <p className="mt-1 text-xs text-gray-500">
          Name, role and status are managed by the officers. Contact one to change them.
        </p>
        <p className="mt-2 text-sm">
          <Link href={`/members/${a.id}`} className="text-brand-primary hover:underline">
            View my public profile
          </Link>
        </p>
      </div>
      <PhotoField
        memberId={a.id}
        name={`${a.preferredName?.trim() || a.firstName} ${a.lastName}`}
        photoVersion={a.photoKey && a.photoUpdatedAt ? a.photoUpdatedAt.getTime() : null}
      />
      <ProfileForm
        mapEnabled={mapEnabled}
        v={{
          preferredName: s(a.preferredName),
          phone: s(a.phone),
          mobile: s(a.mobile),
          street: s(a.street),
          city: s(a.city),
          state: s(a.state),
          postalCode: s(a.postalCode),
          country: s(a.country),
          bio: s(a.bio),
          facebookUrl: s(a.facebookUrl),
          instagramUrl: s(a.instagramUrl),
          xUrl: s(a.xUrl),
          youtubeUrl: s(a.youtubeUrl),
          linkedinUrl: s(a.linkedinUrl),
          websiteUrl: s(a.websiteUrl),
          showOnMap: a.showOnMap,
          showEmail: a.showEmail,
          showPhone: a.showPhone,
          showAddressText: a.showAddressText,
          notificationMode: prefs.mode,
          weeklyDigest: prefs.weeklyDigest,
        }}
      />
      <PushSettings vapidKey={vapidPublicKey()} pushMode={prefs.pushMode} />
    </div>
  );
}
