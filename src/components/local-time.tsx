"use client";

import { useSyncExternalStore } from "react";
import { formatDateTime, timeAgo } from "@/lib/format";

const noopSubscribe = () => () => {};

/**
 * A timestamp in the viewer's own timezone. The server doesn't know that zone, so the server render (and hydration)
 * shows club time with its zone ("3:04 PM EST"); right after hydration it switches to the browser's local time.
 * Components mounted later on the client (e.g. in a dialog) render local time straight away.
 */
export function LocalTime({ at, mode = "datetime", clubTz, className }: { at: Date | string; mode?: "datetime" | "relative"; clubTz?: string; className?: string }) {
  const d = typeof at === "string" ? new Date(at) : at;
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const zone = isClient ? "local" : (clubTz ?? "UTC");
  const text = mode === "relative" ? timeAgo(d, new Date(), zone) : formatDateTime(d, zone, !isClient);
  return (
    <time dateTime={d.toISOString()} title={formatDateTime(d, zone)} className={className} suppressHydrationWarning>
      {text}
    </time>
  );
}
