"use client";

import { CalendarIcon } from "@/components/icons";
import { useEffect, useRef, useState } from "react";

export type AddLinks = { google: string; ics: string; outlookLive: string };

const ITEM = "block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none";

export function AddToCalendar({ links }: { links: AddLinks }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative">
      <button type="button" className="btn-primary gap-2" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <CalendarIcon />
        Add to calendar
        <svg viewBox="0 0 12 12" className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 4.5 6 7.5 9 4.5" />
        </svg>
      </button>
      {open && (
        <div role="menu" aria-label="Add to calendar" className="absolute left-0 top-full z-20 mt-2 w-56 rounded-md border border-gray-200 bg-white py-1 shadow-lg">
          <a role="menuitem" className={ITEM} href={links.google} target="_blank" rel="noopener noreferrer">
            Google Calendar
          </a>
          <a role="menuitem" className={ITEM} href={links.ics}>
            Apple Calendar (.ics)
          </a>
          <a role="menuitem" className={ITEM} href={links.ics}>
            Outlook (.ics)
          </a>
          <a role="menuitem" className={ITEM} href={links.outlookLive} target="_blank" rel="noopener noreferrer">
            Outlook.com
          </a>
        </div>
      )}
    </div>
  );
}
