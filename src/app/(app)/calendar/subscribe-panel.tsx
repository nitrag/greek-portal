"use client";

import { CalendarIcon } from "@/components/icons";
import { useState, useTransition } from "react";
import { getFeedLinksAction, resetFeedLinksAction, type FeedLinksResult } from "./actions";

type Links = Omit<FeedLinksResult, "ok">;

export function SubscribePanel() {
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<Links | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pending, start] = useTransition();

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !links) start(async () => setLinks(await getFeedLinksAction()));
  };
  const copy = async () => {
    if (!links) return;
    await navigator.clipboard.writeText(links.https).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const reset = () =>
    start(async () => {
      setLinks(await resetFeedLinksAction());
      setConfirmReset(false);
    });

  return (
    <>
      <button type="button" className="btn-ghost gap-2" aria-expanded={open} aria-controls="subscribe-panel" onClick={toggle}>
        <CalendarIcon />
        Subscribe
      </button>
      {open && (
        <section id="subscribe-panel" aria-label="Subscribe to the calendar" className="card basis-full space-y-3 border-brand-primary/30">
          <div>
            <h2 className="font-semibold">Subscribe to the calendar</h2>
            <p className="mt-1 text-sm text-gray-600">
              Subscribing adds every event to your own calendar and keeps it up to date automatically, including changes and cancellations. The link is private to you, so do not share it.
            </p>
          </div>
          {links ? (
            <>
              <div className="flex flex-wrap gap-2">
                <a className="btn-primary" href={links.webcal}>
                  Subscribe in Apple Calendar
                </a>
                <a className="btn-primary" href={links.google} target="_blank" rel="noopener noreferrer">
                  Subscribe in Google Calendar
                </a>
                <button type="button" className="btn-ghost" onClick={copy}>
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
              <div>
                <label htmlFor="feed-url" className="label">
                  Calendar link (for Outlook and other apps)
                </label>
                <input id="feed-url" readOnly value={links.https} onFocus={(e) => e.currentTarget.select()} className="input font-mono text-xs" />
              </div>
              <p className="text-xs text-gray-500">Google Calendar refreshes subscribed calendars roughly every 8 to 24 hours; Apple Calendar and Outlook usually update within an hour or so.</p>
              <div className="border-t border-gray-200 pt-3">
                {confirmReset ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-gray-700">The old link will stop working. Reset it?</span>
                    <button type="button" className="btn-danger" disabled={pending} onClick={reset}>
                      Yes, reset link
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => setConfirmReset(false)}>
                      Keep it
                    </button>
                  </div>
                ) : (
                  <button type="button" className="text-sm text-danger hover:underline" onClick={() => setConfirmReset(true)}>
                    Reset link
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-500">Preparing your link…</p>
          )}
        </section>
      )}
    </>
  );
}
