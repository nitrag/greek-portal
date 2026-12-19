"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string };

export const isNavActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((i) => {
        const active = isNavActive(pathname, i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${
              active ? "bg-brand-primary-soft text-brand-primary" : "text-gray-600 hover:bg-gray-100"
            }`}
          >
            {i.label}
          </Link>
        );
      })}
    </>
  );
}
