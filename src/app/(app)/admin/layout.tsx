import { NavLinks } from "@/components/nav-links";
import { requireOfficer } from "@/server/authz";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireOfficer();
  const tabs = [
    { href: "/admin/requests", label: "Access requests" },
    { href: "/admin/members", label: "Members" },
    { href: "/admin/import", label: "CSV import" },
    { href: "/admin/settings", label: "Settings" },
  ];
  return (
    <div className="space-y-6">
      <div className="border-b border-gray-200 pb-3">
        <h1 className="mb-2 text-xl font-semibold">Admin</h1>
        <nav className="-mx-1 flex gap-1 overflow-x-auto">
          <NavLinks items={tabs} />
        </nav>
      </div>
      {children}
    </div>
  );
}
