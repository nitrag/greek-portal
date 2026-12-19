"use client";

import { useActionState } from "react";
import Link from "next/link";
import { SubmitButton } from "@/components/form-bits";
import { unsubscribeDigestAction } from "./actions";

export function ConfirmUnsubscribe({ token }: { token: string }) {
  const [state, action] = useActionState(unsubscribeDigestAction, null);
  if (state?.ok) {
    return (
      <>
        <h1 className="text-xl font-semibold">You&apos;re unsubscribed</h1>
        <p className="text-sm text-gray-600">
          You won&apos;t get the Weekly Digest email anymore. Your other email notifications haven&apos;t changed. You can turn the
          digest back on from your{" "}
          <Link href="/profile" className="text-brand-primary hover:underline">
            profile
          </Link>
          .
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="text-xl font-semibold">Unsubscribe from the Weekly Digest?</h1>
      <p className="text-sm text-gray-600">You&apos;ll stop getting the weekly summary email. Your other email notifications won&apos;t change.</p>
      {state && !state.ok && <p className="text-sm text-danger">{state.error}</p>}
      <form action={action}>
        <input type="hidden" name="t" value={token} />
        <SubmitButton>Unsubscribe</SubmitButton>
      </form>
    </>
  );
}
