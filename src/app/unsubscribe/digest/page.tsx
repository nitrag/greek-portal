import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { getBranding } from "@/server/branding";
import { verifyUnsubscribeToken } from "@/server/unsubscribe-token";
import { ConfirmUnsubscribe } from "./confirm";

export const metadata = { title: "Unsubscribe" };

/**
 * Weekly Digest unsubscribe link: works without signing in for 3 months. Visiting only shows a button, because mail
 * clients and link scanners open links on their own; the button (a POST) unsubscribes.
 */
export default async function UnsubscribeDigestPage({ searchParams }: PageProps<"/unsubscribe/digest">) {
  const t = (await searchParams).t;
  const token = typeof t === "string" ? t : "";
  const valid = !!verifyUnsubscribeToken(token, "digest-unsubscribe");
  const branding = await getBranding();
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="card space-y-4 p-6 text-center sm:p-8">
        <div className="flex justify-center">
          <BrandLogo branding={branding} imgClassName="h-14" textClassName="text-2xl" />
        </div>
        {valid ? (
          <ConfirmUnsubscribe token={token} />
        ) : (
          <>
            <h1 className="text-xl font-semibold">This link has expired</h1>
            <p className="text-sm text-gray-600">
              Unsubscribe links work for 3 months.{" "}
              <Link href="/profile" className="text-brand-primary hover:underline">
                Sign in to change your email settings
              </Link>
              .
            </p>
          </>
        )}
      </div>
    </main>
  );
}
