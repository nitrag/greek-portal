import Link from "next/link";
import { requireOfficer } from "@/server/authz";
import { getBranding } from "@/server/branding";
import { BrandingCard } from "../branding-card";

export const metadata = { title: "Branding" };

export default async function BrandingPage({ searchParams }: PageProps<"/admin/settings/branding">) {
  await requireOfficer();
  const branding = await getBranding();
  const welcome = (await searchParams).welcome === "1";
  return (
    <div className="space-y-4">
      {welcome && (
        <div role="status" className="card border-brand-primary bg-brand-primary-soft">
          <p className="text-sm text-gray-800">
            Welcome! Start by setting your site name and logo, then import or approve members.
          </p>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
            <Link href="/admin/import" className="text-brand-primary underline">
              CSV import
            </Link>
            <Link href="/admin/requests" className="text-brand-primary underline">
              Access requests
            </Link>
          </p>
        </div>
      )}
      <BrandingCard
        initial={{ siteName: branding.siteName, primaryColor: branding.primaryColor, accentColor: branding.accentColor, hasLogo: Boolean(branding.logoKey), logoVersion: branding.logoVersion, iconVersion: branding.icon?.version ?? null }}
      />
    </div>
  );
}
