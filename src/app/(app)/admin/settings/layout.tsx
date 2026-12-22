import { NavLinks } from "@/components/nav-links";
import { requireOfficer } from "@/server/authz";

export default async function SettingsLayout({ children }: LayoutProps<"/admin/settings">) {
  await requireOfficer();
  const tabs = [
    { href: "/admin/settings/branding", label: "Branding" },
    { href: "/admin/settings/features", label: "Features" },
    { href: "/admin/settings/discussions", label: "Discussions" },
    { href: "/admin/settings/notifications", label: "Notifications" },
  ];
  return (
    <div className="space-y-4">
      <nav aria-label="Settings sections" className="-mx-1 flex gap-1 overflow-x-auto">
        <NavLinks items={tabs} />
      </nav>
      {children}
    </div>
  );
}
