"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  className = "btn-primary",
  disabled = false,
}: {
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || disabled}>
      {pending ? "Working…" : children}
    </button>
  );
}

export function FormMessage({ state }: { state: { ok: boolean; message?: string; error?: string } | null }) {
  if (!state) return null;
  return state.ok ? (
    <p className="text-sm text-green-700">{state.message ?? "Done"}</p>
  ) : (
    <p className="text-sm text-danger" role="alert">
      {state.error}
    </p>
  );
}
