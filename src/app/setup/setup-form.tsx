"use client";

import { useActionState, useEffect } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { createAdminAction } from "./actions";

export function SetupForm({ requireToken }: { requireToken: boolean }) {
  const [state, action] = useActionState(createAdminAction, null);
  const f = state && !state.ok ? state.fields : undefined;
  const signingIn = state?.ok === true;

  useEffect(() => {
    if (state?.ok) window.location.assign(state.signInPath);
  }, [state]);

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="firstName" className="label">
            First name
          </label>
          <input id="firstName" name="firstName" defaultValue={f?.firstName} required maxLength={100} autoComplete="given-name" className="input" />
        </div>
        <div>
          <label htmlFor="lastName" className="label">
            Last name
          </label>
          <input id="lastName" name="lastName" defaultValue={f?.lastName} required maxLength={100} autoComplete="family-name" className="input" />
        </div>
      </div>
      <div>
        <label htmlFor="email" className="label">
          Email address
        </label>
        <input id="email" name="email" defaultValue={f?.email} type="email" required autoComplete="email" className="input" />
        <p className="mt-1 text-xs text-gray-500">You will sign in with a magic link sent to this address next time.</p>
      </div>
      <div>
        <label htmlFor="siteName" className="label">
          Site name <span className="font-normal text-gray-400">(optional)</span>
        </label>
        <input id="siteName" name="siteName" defaultValue={f?.siteName} maxLength={60} placeholder="Greek" className="input" />
      </div>
      {requireToken && (
        <div>
          <label htmlFor="setupToken" className="label">
            Setup token
          </label>
          <input id="setupToken" name="setupToken" type="password" required autoComplete="off" className="input" />
          <p className="mt-1 text-xs text-gray-500">The value of SETUP_TOKEN in the server environment.</p>
        </div>
      )}
      <FormMessage state={state?.ok ? null : state} />
      {signingIn && <p className="text-sm text-gray-600">Administrator created. Signing you in…</p>}
      <SubmitButton disabled={signingIn}>Create admin</SubmitButton>
    </form>
  );
}
