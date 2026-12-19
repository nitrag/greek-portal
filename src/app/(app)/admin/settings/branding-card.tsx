"use client";

import { useActionState, useRef, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { LOGO_MAX_BYTES, LOGO_TYPES, logoSrc } from "@/lib/branding";
import { IconField } from "./icon-field";
import { confirmLogoAction, removeLogoAction, saveBranding, startLogoUploadAction } from "./actions";

const HEX = /^#[0-9a-fA-F]{6}$/;

function ColorField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const valid = HEX.test(value);
  return (
    <div>
      <label htmlFor={`${id}-hex`} className="label">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={valid ? value.toLowerCase() : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-10 w-12 cursor-pointer rounded-md border border-gray-300 bg-white p-1"
        />
        <input
          id={`${id}-hex`}
          name={id}
          className={`input font-mono uppercase ${valid ? "" : "!border-danger"}`}
          value={value}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={!valid}
          onChange={(e) => onChange(e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`)}
        />
      </div>
    </div>
  );
}

/** Mini header using the colors being edited (inline styles: the real tokens come from the saved settings). */
function Preview({ siteName, logoVersion, primary, accent }: { siteName: string; logoVersion: number | null; primary: string; accent: string }) {
  const p = HEX.test(primary) ? primary : "#2F4B8A";
  const a = HEX.test(accent) ? accent : "#C0392B";
  const soft = `color-mix(in srgb, ${p} 10%, white)`;
  return (
    <div aria-label="Preview" className="overflow-hidden rounded-md border border-gray-200 bg-white" data-testid="branding-preview">
      <div className="flex items-center gap-3 px-3 py-2">
        {logoVersion !== null ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoSrc(logoVersion)} alt="" className="h-8 w-auto max-w-[8rem] object-contain" />
        ) : (
          <span className="max-w-[10rem] truncate text-base font-bold tracking-tight" style={{ color: p }}>
            {siteName || "Greek"}
          </span>
        )}
        <span className="rounded-md px-3 py-1 text-sm font-medium" style={{ background: soft, color: p }}>
          Discussion
        </span>
        <span className="hidden text-sm text-gray-600 sm:inline">Calendar</span>
        <span className="ml-auto hidden items-center gap-2 sm:inline-flex">
          <span className="rounded-md px-3 py-1 text-xs font-medium text-white" style={{ background: p }}>
            Button
          </span>
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: a }} title="Accent" />
        </span>
      </div>
      <div className="h-1" style={{ background: `linear-gradient(to right, ${a}, ${p})` }} />
    </div>
  );
}

export function BrandingCard({
  initial,
}: {
  initial: { siteName: string; primaryColor: string; accentColor: string; hasLogo: boolean; logoVersion: number; iconVersion: number | null };
}) {
  const [state, action] = useActionState(saveBranding, null);
  const [siteName, setSiteName] = useState(initial.siteName);
  const [primary, setPrimary] = useState(initial.primaryColor);
  const [accent, setAccent] = useState(initial.accentColor);
  const [logoVersion, setLogoVersion] = useState<number | null>(initial.hasLogo ? initial.logoVersion : null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!(file.type in LOGO_TYPES)) return setError("Use a PNG, JPEG or WebP image.");
    if (file.size > LOGO_MAX_BYTES) return setError("The logo is larger than 2 MB.");
    setBusy("upload");
    try {
      const start = await startLogoUploadAction(file.type, file.size);
      if (!start.ok) throw new Error(start.error);
      const put = await fetch(start.slot.url, { method: "PUT", headers: start.slot.headers, body: file });
      if (!put.ok) throw new Error(`Upload failed (${put.status}).`);
      const done = await confirmLogoAction(start.slot.key);
      if (!done.ok) throw new Error(done.error);
      setLogoVersion(done.logoVersion);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function onRemove() {
    setError(null);
    setBusy("remove");
    try {
      await removeLogoAction();
      setLogoVersion(null);
    } catch {
      setError("Could not remove the logo.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card space-y-5" aria-labelledby="branding-title">
      <div>
        <h2 id="branding-title" className="font-semibold">
          Branding
        </h2>
        <p className="mt-1 text-sm text-gray-600">The name, logo and colors shown in the header, sign-in page, emails and calendar feeds.</p>
      </div>

      <div className="space-y-2">
        <span className="label">Logo</span>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-20 w-48 items-center justify-center rounded-md border border-dashed border-gray-300 bg-gray-50 p-2">
            {logoVersion !== null ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoSrc(logoVersion)} alt="Current logo" data-testid="logo-preview" className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs text-gray-500">No logo: the site name is shown</span>
            )}
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-ghost" disabled={busy !== null} onClick={() => input.current?.click()}>
                {busy === "upload" ? "Uploading…" : logoVersion !== null ? "Change logo" : "Upload logo"}
              </button>
              {logoVersion !== null && (
                <button type="button" className="btn-ghost" disabled={busy !== null} onClick={onRemove}>
                  {busy === "remove" ? "Removing…" : "Remove"}
                </button>
              )}
            </div>
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              aria-label="Logo file"
              data-testid="logo-input"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
            <p className="text-xs text-gray-500">PNG, JPEG or WebP, up to 2 MB. A wide image about 40 px tall works best. Applied as soon as it uploads.</p>
          </div>
        </div>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </div>

      <IconField siteName={siteName} primary={primary} initialVersion={initial.iconVersion} />

      <form action={action} className="space-y-5">
        <div>
          <label htmlFor="siteName" className="label">
            Site name
          </label>
          <input id="siteName" name="siteName" className="input sm:max-w-sm" value={siteName} maxLength={60} required onChange={(e) => setSiteName(e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 sm:max-w-xl">
          <ColorField id="primaryColor" label="Primary color" value={primary} onChange={setPrimary} />
          <ColorField id="accentColor" label="Accent color" value={accent} onChange={setAccent} />
        </div>
        <div className="space-y-1">
          <span className="label">Preview</span>
          <Preview siteName={siteName} logoVersion={logoVersion} primary={primary} accent={accent} />
        </div>
        <div className="flex items-center gap-3">
          <SubmitButton disabled={!HEX.test(primary) || !HEX.test(accent) || !siteName.trim()}>Save branding</SubmitButton>
          <FormMessage state={state} />
        </div>
      </form>
    </section>
  );
}
