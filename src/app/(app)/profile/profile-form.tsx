"use client";

import { useActionState, useState } from "react";
import { BIO_MAX, bioLength } from "@/lib/bio";
import { SOCIAL_LABELS } from "@/lib/social";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import type { ActionResult } from "@/server/members";
import { DEFAULT_NOTIFICATION_MODE, NOTIFICATION_OPTIONS } from "@/lib/notification-modes";
import { saveProfile } from "./actions";

export type ProfileValues = {
  preferredName: string;
  phone: string;
  mobile: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  bio: string;
  facebookUrl: string;
  instagramUrl: string;
  xUrl: string;
  youtubeUrl: string;
  linkedinUrl: string;
  websiteUrl: string;
  showOnMap: boolean;
  showEmail: boolean;
  showPhone: boolean;
  showAddressText: boolean;
  notificationMode: string;
  weeklyDigest: boolean;
};


const LINKS = [
  ["facebookUrl", "facebook", "facebook.com/name"],
  ["instagramUrl", "instagram", "@name"],
  ["xUrl", "x", "@name"],
  ["youtubeUrl", "youtube", "@channel"],
  ["linkedinUrl", "linkedin", "linkedin.com/in/name"],
  ["websiteUrl", "website", "https://example.com"],
] as const;

function Field({ name, label, value, className = "", placeholder }: { name: string; label: string; value: string; className?: string; placeholder?: string }) {
  return (
    <div className={className}>
      <label htmlFor={name} className="label">
        {label}
      </label>
      <input id={name} name={name} defaultValue={value} placeholder={placeholder} className="input" />
    </div>
  );
}

function BioField({ value }: { value: string }) {
  const [text, setText] = useState(value);
  const n = bioLength(text);
  const over = n > BIO_MAX;
  return (
    <div>
      <label htmlFor="bio" className="label">
        Bio
      </label>
      <textarea
        id="bio"
        name="bio"
        rows={6}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-describedby="bio-count"
        aria-invalid={over}
        className="input"
        placeholder="Tell other members about yourself. Markdown is supported."
      />
      <p id="bio-count" data-testid="bio-count" className={`mt-1 text-right text-xs ${over ? "font-medium text-danger" : "text-gray-500"}`}>
        {n} / {BIO_MAX}
      </p>
    </div>
  );
}

function Check({ name, label, hint, checked }: { name: string; label: string; hint?: string; checked: boolean }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-1 size-4 accent-brand-primary" />
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-gray-500">{hint}</span>}
      </span>
    </label>
  );
}

export function ProfileForm({ v, mapEnabled = true }: { v: ProfileValues; mapEnabled?: boolean }) {
  const [state, action] = useActionState<ActionResult | null, FormData>(saveProfile, null);
  return (
    <form action={action} className="space-y-6">
      <section className="card space-y-4">
        <h2 className="font-semibold">About you</h2>
        <BioField value={v.bio} />
        <div className="grid gap-4 sm:grid-cols-2">
          {LINKS.map(([name, platform, placeholder]) => (
            <Field key={name} name={name} label={SOCIAL_LABELS[platform]} value={v[name]} placeholder={placeholder} />
          ))}
        </div>
        <p className="text-xs text-gray-500">Paste a link or just a handle, like @yourname.</p>
      </section>
      <section className="card space-y-4">
        <h2 className="font-semibold">Contact</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="preferredName" label="Preferred name" value={v.preferredName} className="sm:col-span-2" />
          <Field name="phone" label="Phone" value={v.phone} />
          <Field name="mobile" label="Mobile" value={v.mobile} />
        </div>
      </section>
      <section className="card space-y-4">
        <h2 className="font-semibold">Address</h2>
        <div className="grid gap-4 sm:grid-cols-6">
          <Field name="street" label="Street" value={v.street} className="sm:col-span-6" />
          <Field name="city" label="City" value={v.city} className="sm:col-span-3" />
          <Field name="state" label="State" value={v.state} className="sm:col-span-1" />
          <Field name="postalCode" label="Postal code" value={v.postalCode} className="sm:col-span-2" />
          <Field name="country" label="Country" value={v.country} className="sm:col-span-6" />
        </div>
      </section>
      <section className="card space-y-4">
        <h2 className="font-semibold">Privacy</h2>
        {mapEnabled ? (
          <Check name="showOnMap" label="Show me on the member map" checked={v.showOnMap} />
        ) : (
          // map is off: keep the stored choice
          <input type="hidden" name="showOnMap" value={v.showOnMap ? "true" : "false"} />
        )}
        <Check name="showEmail" label="Show my email to other members" checked={v.showEmail} />
        <Check
          name="showAddressText"
          label="Show my street address"
          hint="Otherwise an approximate location is displayed on the map."
          checked={v.showAddressText}
        />
        <Check name="showPhone" label="Show my phone numbers to other members" checked={v.showPhone} />
      </section>
      <section className="card">
        <fieldset className="space-y-3">
          <legend className="mb-3 font-semibold">Email notifications</legend>
          {NOTIFICATION_OPTIONS.map((o) => (
            <label key={o.value} className="flex items-start gap-3 text-sm">
              <input
                type="radio"
                name="notificationMode"
                value={o.value}
                defaultChecked={v.notificationMode === o.value}
                className="mt-1 size-4 accent-brand-primary"
              />
              <span>
                <span className="font-medium">
                  {o.label}
                  {o.value === DEFAULT_NOTIFICATION_MODE && <span className="font-normal text-gray-500"> (default)</span>}
                </span>
                {o.hint && <span className="block text-gray-500">{o.hint}</span>}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="mt-4 border-t border-gray-100 pt-4">
          <Check
            name="weeklyDigest"
            label="Send Weekly Digest email"
            hint="A weekly summary of new discussion threads, photos added, events and more."
            checked={v.weeklyDigest}
          />
        </div>
      </section>
      <div className="flex items-center gap-4">
        <SubmitButton>Save profile</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
