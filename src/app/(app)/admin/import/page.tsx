import { requireOfficer } from "@/server/authz";
import { ImportClient } from "./import-client";

// Confirming an import also geocodes new addresses in the background (after()).
export const maxDuration = 300;

export const metadata = { title: "CSV import" };

export default async function ImportPage() {
  await requireOfficer();
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Upload a members CSV to see a preview of what would change. Nothing is saved until you confirm. Profiles that
        members have edited keep their contact details. Use the canonical snake_case headers (see the README), or
        map your own headers in <code>config/import-columns.json</code>.
      </p>
      <ImportClient />
    </div>
  );
}
