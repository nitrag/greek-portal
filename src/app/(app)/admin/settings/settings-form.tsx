"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { saveFeatureFlags } from "./actions";

type Item = { key: string; label: string; description: string; enabled: boolean };

export function SettingsForm({ features }: { features: Item[] }) {
  const [state, action] = useActionState(saveFeatureFlags, null);
  return (
    <form action={action} className="space-y-4">
      {features.map((f) => (
        <div key={f.key} className="card flex items-start gap-4">
          <div className="flex-1">
            <label htmlFor={`feature-${f.key}`} className="font-semibold">
              {f.label}
            </label>
            <p id={`feature-${f.key}-desc`} className="mt-1 text-sm text-gray-600">
              {f.description}
            </p>
          </div>
          <label className="relative mt-1 inline-flex cursor-pointer items-center">
            <input
              id={`feature-${f.key}`}
              name={f.key}
              type="checkbox"
              role="switch"
              defaultChecked={f.enabled}
              aria-describedby={`feature-${f.key}-desc`}
              className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
            />
            <span className="pointer-events-none h-6 w-11 rounded-full bg-gray-300 transition peer-checked:bg-brand-primary peer-focus-visible:ring-2 peer-focus-visible:ring-brand-primary peer-focus-visible:ring-offset-2" />
            <span className="pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
          </label>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <SubmitButton>Save settings</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
