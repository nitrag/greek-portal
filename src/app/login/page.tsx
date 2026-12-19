import { redirect } from "next/navigation";
import { needsSetup } from "@/server/setup";
import { resolveMember } from "@/server/authz";
import { BrandLogo } from "@/components/brand-logo";
import { getBranding } from "@/server/branding";
import { turnstileConfig } from "@/server/turnstile";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await needsSetup()) redirect("/setup");
  const m = await resolveMember();
  if (m.state === "member") redirect("/");
  if (m.state === "pending") redirect("/pending");
  const branding = await getBranding();
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="card space-y-6 p-6 sm:p-8">
        <div className="space-y-3 text-center">
          {branding.logoKey ? (
            <>
              <div className="flex justify-center">
                <BrandLogo branding={branding} imgClassName="h-16" />
              </div>
              <h1 className="sr-only">Sign in to {branding.siteName}</h1>
            </>
          ) : (
            <h1 className="break-words text-2xl font-bold tracking-tight text-brand-primary">{branding.siteName}</h1>
          )}
          <p className="text-sm text-gray-600">Sign in with an emailed link or code. No password needed.</p>
        </div>
        <LoginForm turnstile={turnstileConfig()} />
      </div>
    </main>
  );
}
