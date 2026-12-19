import { redirect } from "next/navigation";
import { needsSetup } from "@/server/setup";
import { resolveMember } from "@/server/authz";
import { BrandLogo } from "@/components/brand-logo";
import { getBranding } from "@/server/branding";
import { SignOutButton } from "@/components/sign-out-button";

export const metadata = { title: "Waiting for approval" };

export default async function PendingPage() {
  if (await needsSetup()) redirect("/setup");
  const m = await resolveMember();
  if (m.state === "anonymous") redirect("/login");
  if (m.state === "member") redirect("/");
  const branding = await getBranding();
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="card space-y-4 p-6 text-center sm:p-8">
        <div className="flex justify-center">
          <BrandLogo branding={branding} imgClassName="h-14" textClassName="text-2xl" />
        </div>
        {m.denied ? (
          <>
            <h1 className="text-xl font-semibold">Access not approved</h1>
            <p className="text-sm text-gray-600">
              Your request for <strong>{m.user.email}</strong> was not approved. Contact an officer if you
              think this is a mistake.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Waiting for approval</h1>
            <p className="text-sm text-gray-600">
              We could not match <strong>{m.user.email}</strong> to a member record, so an officer needs to approve
              your access. You will be able to sign in once that is done.
            </p>
          </>
        )}
        <SignOutButton />
      </div>
    </main>
  );
}
