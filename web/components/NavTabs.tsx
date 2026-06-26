"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Blueprint" },
  { href: "/cloudflare", label: "Cloudflare" },
  { href: "/supabase", label: "Supabase" },
];

export default function NavTabs() {
  const pathname = usePathname();
  return (
    <nav className="nav">
      <div className="nav-inner">
        <span className="nav-brand">STOA</span>
        <div className="nav-tabs">
          {TABS.map((t) => {
            const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={active ? "nav-tab active" : "nav-tab"}
              >
                {t.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
