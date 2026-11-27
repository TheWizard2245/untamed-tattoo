"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/admin/bookings", label: "Bookings" },
  { href: "/admin/sales", label: "Sales pop-ups" },
  { href: "/admin/profile", label: "Artist profile" },
  { href: "/admin/portfolio", label: "Portfolio" },
];

export default function AdminNav() {
  const path = usePathname();
  return (
    <nav className="admin-tabs" aria-label="Dashboard sections">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href || path.startsWith(`${t.href}/`) ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
      <a href="/" target="_blank" rel="noopener" className="admin-viewsite">View site ↗</a>
    </nav>
  );
}
