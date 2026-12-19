"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import type { ActionResult } from "@/server/members";
import { approveCreate, approveLink, deny } from "./actions";

export function CreateForm({ requestId, firstName, lastName }: { requestId: string; firstName: string; lastName: string }) {
  const [state, action] = useActionState<ActionResult | null, FormData>(approveCreate, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <div>
        <label className="label">First name</label>
        <input name="firstName" defaultValue={firstName} className="input w-40" required />
      </div>
      <div>
        <label className="label">Last name</label>
        <input name="lastName" defaultValue={lastName} className="input w-40" required />
      </div>
      <SubmitButton>Approve as new member</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function LinkForm({ requestId, memberId, label }: { requestId: string; memberId: string; label: string }) {
  const [state, action] = useActionState<ActionResult | null, FormData>(approveLink, null);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="memberId" value={memberId} />
      <SubmitButton className="btn-ghost !py-1">Link and approve</SubmitButton>
      <span className="text-sm">{label}</span>
      <FormMessage state={state} />
    </form>
  );
}

export function DenyForm({ requestId }: { requestId: string }) {
  const [state, action] = useActionState<ActionResult | null, FormData>(deny, null);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <SubmitButton className="btn-ghost !text-danger">Deny</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
