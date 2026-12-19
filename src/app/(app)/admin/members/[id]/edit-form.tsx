"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { labelForRole, labelForStatus, MEMBER_ROLES, MEMBER_STATUSES } from "@/lib/format";
import type { ActionResult } from "@/server/members";
import { addEmail, saveMember } from "./actions";

function F({ name, label, v, type = "text", className = "" }: { name: string; label: string; v: string | null; type?: string; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={name} className="label">
        {label}
      </label>
      <input id={name} name={name} type={type} defaultValue={v ?? ""} className="input" />
    </div>
  );
}

export type EditValues = Record<
  | "salutation" | "firstName" | "middleName" | "lastName" | "preferredName" | "joinedOn" | "graduatedOn" | "birthdate"
  | "street" | "city" | "state" | "postalCode" | "country" | "phone" | "workPhone" | "mobile"
  | "status" | "role" | "title",
  string | null
>;

export function EditForm({ id, v }: { id: string; v: EditValues }) {
  const [state, action] = useActionState<ActionResult | null, FormData>(saveMember, null);
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="id" value={id} />
      <section className="card space-y-4">
        <h2 className="font-semibold">Name</h2>
        <div className="grid gap-4 sm:grid-cols-4">
          <F name="salutation" label="Salutation" v={v.salutation} />
          <F name="firstName" label="First name" v={v.firstName} />
          <F name="middleName" label="Middle name" v={v.middleName} />
          <F name="lastName" label="Last name" v={v.lastName} />
          <F name="preferredName" label="Preferred name" v={v.preferredName} className="sm:col-span-2" />
        </div>
      </section>
      <section className="card space-y-4">
        <h2 className="font-semibold">Chapter</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <F name="joinedOn" label="Joined (YYYY-MM-DD)" v={v.joinedOn} type="date" />
          <F name="graduatedOn" label="Graduated" v={v.graduatedOn} type="date" />
          <F name="birthdate" label="Birthdate (officers only)" v={v.birthdate} type="date" />
          <div>
            <label htmlFor="status" className="label">Status</label>
            <select id="status" name="status" defaultValue={v.status ?? "active"} className="input">
              {MEMBER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {labelForStatus(s)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="role" className="label">Role</label>
            <select id="role" name="role" defaultValue={v.role ?? "member"} className="input">
              {MEMBER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {labelForRole(r)}
                </option>
              ))}
            </select>
          </div>
          <F name="title" label="Officer title" v={v.title} />
        </div>
      </section>
      <section className="card space-y-4">
        <h2 className="font-semibold">Contact</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <F name="phone" label="Phone" v={v.phone} />
          <F name="workPhone" label="Work phone" v={v.workPhone} />
          <F name="mobile" label="Mobile" v={v.mobile} />
          <F name="street" label="Street" v={v.street} className="sm:col-span-3" />
          <F name="city" label="City" v={v.city} />
          <F name="state" label="State" v={v.state} />
          <F name="postalCode" label="Postal code" v={v.postalCode} />
          <F name="country" label="Country" v={v.country} />
        </div>
      </section>
      <div className="flex items-center gap-4">
        <SubmitButton>Save</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function AddEmailForm({ id }: { id: string }) {
  const [state, action] = useActionState<ActionResult | null, FormData>(addEmail, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <div>
        <label className="label">Add email</label>
        <input name="email" type="email" required className="input w-64" />
      </div>
      <select name="kind" className="input w-32" defaultValue="personal">
        <option>personal</option>
        <option>work</option>
        <option>alternate</option>
        <option>login</option>
      </select>
      <SubmitButton className="btn-ghost">Add</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
