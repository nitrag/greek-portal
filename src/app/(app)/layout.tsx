import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { needsSetup } from "@/server/setup";
import Link from "next/link";
import { isOfficer, requireMember } from "@/server/authz";
import type { NavItem } from "@/components/nav-links";
import { HeaderBar } from "@/components/header-bar";
import { NotificationBell } from "@/components/notification-bell";
import { PushPrompt } from "@/components/push-prompt";
import { PUSH_PROMPT_COOKIE } from "@/lib/push";
import { PushSync } from "@/components/push-sync";
import { pushConfigured, vapidPublicKey } from "@/server/push";
import { Suspense } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { getBranding } from "@/server/branding";
import { getFeatureFlags } from "@/server/features";
import { unreadNotificationCount } from "@/server/discussion";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  if (await needsSetup()) redirect("/setup");
  const m = await requireMember();
  const features = await getFeatureFlags();
  const branding = await getBranding();
  const items: NavItem[] = [
    { href: "/", label: "Discussion" },
    ...(features.calendar ? [{ href: "/calendar", label: "Calendar" }] : []),
    ...(features.gallery ? [{ href: "/gallery", label: "Gallery" }] : []),
    ...(features.map ? [{ href: "/map", label: "Map" }] : []),
    ...(isOfficer(m) ? [{ href: "/admin", label: "Admin" }] : []),
  ];
  const unread = await unreadNotificationCount({ memberId: m.member.id, isOfficer: isOfficer(m) });

  const fullName = `${m.member.preferredName || m.member.firstName} ${m.member.lastName}`.trim();
  const photoVersion = m.member.photoKey && m.member.photoUpdatedAt ? m.member.photoUpdatedAt.getTime() : null;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-gray-200 bg-white pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        <HeaderBar
          items={items}
          user={{ id: m.member.id, name: fullName, photoVersion }}
          logo={
            <Link href="/" className="block">
              <BrandLogo branding={branding} />
            </Link>
          }
          bell={<NotificationBell key={unread} initial={unread} />}
        />
        <div className="h-1 bg-gradient-to-r from-brand-accent to-brand-primary" />
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
      <Suspense>
        <PushSync enabled={pushConfigured()} />
      </Suspense>
      {!(await cookies()).has(PUSH_PROMPT_COOKIE) && <PushPrompt vapidKey={vapidPublicKey()} />}
    </div>
  );
}
