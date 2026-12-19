import { FEATURES } from "@/lib/features";
import { requireOfficer } from "@/server/authz";
import { getFeatureFlags } from "@/server/features";
import { SettingsForm } from "../settings-form";

export const metadata = { title: "Features" };

export default async function FeaturesPage() {
  await requireOfficer();
  const flags = await getFeatureFlags();
  return (
    <div className="space-y-4">
      <h2 className="font-semibold">Features</h2>
      <p className="-mt-2 text-sm text-gray-600">
        Turn features off for everyone, officers included. Nothing is deleted: turning a feature back on restores it as it was.
      </p>
      <SettingsForm features={FEATURES.map((f) => ({ key: f.key, label: f.label, description: f.description, enabled: flags[f.key] }))} />
    </div>
  );
}
