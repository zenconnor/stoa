"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const TABS = [
  { href: "/", label: "Blueprint" },
  { href: "/c4", label: "C4" },
  { href: "/cloudflare", label: "Cloudflare" },
  { href: "/supabase", label: "Supabase" },
];

type Mode = "light" | "dark";

function ThemeToggle() {
  const [mode, setMode] = useState<Mode>("light");

  // Sync from whatever the pre-paint script set on <html>.
  useEffect(() => {
    setMode((document.documentElement.dataset.theme as Mode) || "light");
  }, []);

  const toggle = () => {
    const next: Mode = mode === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("stoa-theme", next);
    } catch {
      /* private mode / no storage — theme just won't persist */
    }
    setMode(next);
  };

  return (
    <button
      type="button"
      className="nav-toggle"
      onClick={toggle}
      aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={mode === "dark" ? "Light mode" : "Dark mode"}
      suppressHydrationWarning
    >
      {mode === "dark" ? "☀" : "☾"}
    </button>
  );
}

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
              <Link key={t.href} href={t.href} className={active ? "nav-tab active" : "nav-tab"}>
                {t.label}
              </Link>
            );
          })}
        </div>
        <ThemeToggle />
      </div>
    </nav>
  );
}
