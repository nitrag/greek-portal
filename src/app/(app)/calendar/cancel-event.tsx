"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/form-bits";
import { cancelEventAction } from "./actions";

/** Two-step cancel: the first click only asks for confirmation. */
export function CancelEvent({ id }: { id: string }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className="btn-ghost text-danger" onClick={() => setConfirming(true)}>
        Cancel event
      </button>
    );
  }
  return (
    <form action={cancelEventAction} className="flex flex-wrap items-center gap-2 rounded-md border border-danger/30 bg-red-50 px-3 py-2">
      <input type="hidden" name="id" value={id} />
      <span className="text-sm text-gray-800">Cancel this event? It stays on the calendar marked as cancelled.</span>
      <SubmitButton className="btn-danger">Yes, cancel event</SubmitButton>
      <button type="button" className="btn-ghost" onClick={() => setConfirming(false)}>
        Keep event
      </button>
    </form>
  );
}
