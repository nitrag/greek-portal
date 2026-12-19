import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { getSession } from "@/server/authz";
import { getBranding } from "@/server/branding";
import { needsSetup } from "@/server/setup";
import { SetupForm } from "./setup-form";

export const metadata = { title: "Create admin" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (!(await needsSetup())) redirect((await getSession()) ? "/" : "/login");
  const branding = await getBranding();
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="card space-y-6 p-6 sm:p-8">
        <div className="space-y-3 text-center">
          <div className="flex justify-center">
            <BrandLogo branding={branding} imgClassName="h-16" textClassName="text-2xl" />
          </div>
          <h1 className="text-xl font-semibold">Create admin</h1>
          <p className="text-sm text-gray-600">
            Create the first administrator account. You can invite or import everyone else afterwards.
          </p>
        </div>
        <SetupForm requireToken={Boolean(process.env.SETUP_TOKEN)} />
      </div>
    </main>
  );
}
