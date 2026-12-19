"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { authClient } from "@/lib/auth-client";
import { isNavActive, type NavItem } from "@/components/nav-links";

const GAP = 4; // px, matches gap-1 between nav links
const LINK = "whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium";
const ROW = "block w-full px-3 py-2 text-left text-sm focus:outline-none focus-visible:bg-gray-100";

export type HeaderUser = { id: string; name: string; photoVersion: number | null };

/**
 * Single-row header: logo, priority+ nav (links that don't fit spill into the menu), bell, menu trigger
 * (avatar on >= sm, hamburger below). `logo` and `bell` are server-rendered slots.
 */
export function HeaderBar({ items, user, logo, bell }: { items: NavItem[]; user: HeaderUser; logo: ReactNode; bell: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  // ---- priority+ overflow: render everything, measure before paint, then hide what doesn't fit ----
  const navRef = useRef<HTMLElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(items.length);
  const itemsKey = items.map((i) => i.href).join("|");

  const measure = useCallback(() => {
    const nav = navRef.current;
    const probe = measureRef.current;
    if (!nav || !probe) return;
    const avail = nav.clientWidth;
    let used = 0;
    let n = 0;
    for (const el of Array.from(probe.children)) {
      const w = el.getBoundingClientRect().width + (n > 0 ? GAP : 0);
      if (used + w > avail + 0.5) break;
      used += w;
      n++;
    }
    setVisibleCount(n);
  }, []);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (navRef.current) ro.observe(navRef.current);
    if (measureRef.current) ro.observe(measureRef.current); // web fonts changing link widths
    return () => ro.disconnect();
  }, [measure, itemsKey]);

  const visible = items.slice(0, visibleCount);
  const overflow = items.slice(visibleCount);

  // ---- dropdown ----
  const [openAt, setOpenAt] = useState<string | null>(null); // pathname the menu was opened on: navigating closes it
  const open = openAt === pathname;
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const avatarBtn = useRef<HTMLButtonElement>(null);
  const burgerBtn = useRef<HTMLButtonElement>(null);

  const close = useCallback((refocus: boolean) => {
    setOpenAt(null);
    if (refocus) {
      const t = [avatarBtn.current, burgerBtn.current].find((b) => b && b.offsetParent !== null);
      t?.focus();
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpenAt(null);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "Tab") {
      close(false);
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const els = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
      const i = els.indexOf(document.activeElement as HTMLElement);
      const next = e.key === "Home" ? 0 : e.key === "End" ? els.length - 1 : e.key === "ArrowDown" ? (i + 1) % els.length : (i - 1 + els.length) % els.length;
      els[next]?.focus();
    }
  };

  const toggle = () => setOpenAt(open ? null : pathname);
  const triggerCls = "relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50";

  return (
    <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2 sm:gap-4" onKeyDown={onKeyDown}>
      <div className="shrink-0">{logo}</div>

      <nav ref={navRef} aria-label="Main" className="relative min-w-0 flex-1 overflow-hidden">
        <div className="flex gap-1">
          {visible.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              aria-current={isNavActive(pathname, i.href) ? "page" : undefined}
              className={`${LINK} shrink-0 ${isNavActive(pathname, i.href) ? "bg-brand-primary-soft text-brand-primary" : "text-gray-600 hover:bg-gray-100"}`}
            >
              {i.label}
            </Link>
          ))}
        </div>
        {/* hidden natural-width copy of every link, used only for measuring */}
        <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute left-0 top-0 flex w-max gap-1">
          {items.map((i) => (
            <span key={i.href} className={LINK}>
              {i.label}
            </span>
          ))}
        </div>
      </nav>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {bell}
        <div ref={wrapRef} className="relative">
          <button
            ref={avatarBtn}
            type="button"
            aria-label="Account menu"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={toggle}
            className={`${triggerCls} group relative hidden sm:block`}
          >
            <Avatar memberId={user.id} name={user.name} photoVersion={user.photoVersion} size="md" />
            {/* Chevron badge on the avatar's lower-right corner, so it reads as a dropdown. */}
            <span
              aria-hidden
              className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-gray-200 text-gray-700 ring-2 ring-white group-hover:bg-gray-300"
            >
              <svg
                viewBox="0 0 12 12"
                className={`h-2.5 w-2.5 transition-transform ${open ? "rotate-180" : ""}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 4.5 6 7.5 9 4.5" />
              </svg>
            </span>
          </button>
          <button
            ref={burgerBtn}
            type="button"
            aria-label="Menu"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={toggle}
            className={`${triggerCls} rounded-md p-1.5 text-gray-600 hover:bg-gray-100 sm:hidden`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          {open && (
            <div
              ref={panelRef}
              role="menu"
              aria-label="Account"
              className="absolute right-0 top-full z-20 mt-2 w-56 rounded-md border border-gray-200 bg-white py-1 shadow-lg"
            >
              <div className="truncate px-3 py-2 text-xs text-gray-500">{user.name}</div>
              {overflow.map((i) => {
                const active = isNavActive(pathname, i.href);
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    role="menuitem"
                    aria-current={active ? "page" : undefined}
                    className={`${ROW} ${active ? "bg-brand-primary-soft font-medium text-brand-primary" : "text-gray-700 hover:bg-gray-100"}`}
                  >
                    {i.label}
                  </Link>
                );
              })}
              {overflow.length > 0 && <div role="separator" className="my-1 border-t border-gray-200" />}
              <Link href="/profile" role="menuitem" className={`${ROW} text-gray-700 hover:bg-gray-100`}>
                My Profile
              </Link>
              <button
                type="button"
                role="menuitem"
                className={`${ROW} text-gray-700 hover:bg-gray-100`}
                onClick={async () => {
                  await authClient.signOut();
                  router.push("/login");
                  router.refresh();
                }}
              >
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
