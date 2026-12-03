"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";

const groups = [
  {
    label: "Analytics",
    links: [
      { href: "/", label: "Overview", icon: "◧" },
      { href: "/sales", label: "Sales", icon: "↗" },
      { href: "/customers", label: "Customers", icon: "◎" },
      { href: "/products", label: "Products & Sellers", icon: "▦" },
      { href: "/logistics", label: "Logistics", icon: "⇄" },
      { href: "/returns", label: "Returns & Payments", icon: "↺" },
    ],
  },
  {
    label: "Intelligence",
    links: [
      { href: "/ai", label: "AI / ML Lab", icon: "✦" },
      { href: "/engineering", label: "Data Engineering", icon: "⛁" },
    ],
  },
];

export default function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
  }, []);

  const toggle = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {}
    setDark(!dark);
  };

  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-b border-line bg-surface lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-3 p-4">
          <Link href="/" className="min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="ecommerce" width={944} height={290} className="logo-light h-auto w-36" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-dark.png" alt="ecommerce" width={944} height={290} className="logo-dark h-auto w-36" />
            <p className="mt-1 text-xs text-muted">Pakistan Analytics Platform</p>
          </Link>
          <button onClick={toggle} className="btn ml-auto" aria-label="Toggle dark mode">
            {dark ? "☀" : "☾"}
          </button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:block lg:overflow-visible">
          {groups.map((g) => (
            <div key={g.label} className="flex gap-1 lg:mb-4 lg:block">
              <p className="hidden px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-muted lg:block">{g.label}</p>
              {g.links.map((l) => {
                const active = pathname === l.href;
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm transition ${
                      active ? "bg-wash font-semibold text-ink" : "text-muted hover:bg-wash hover:text-ink"
                    }`}
                  >
                    <span aria-hidden className={`w-4 text-center ${active ? "text-accent" : ""}`}>{l.icon}</span>
                    {l.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <main key={pathname} className="fade-in mx-auto max-w-7xl space-y-5 p-4 lg:p-7">{children}</main>
        <footer className="px-6 py-6 text-center text-xs text-muted">
          Synthetic data for portfolio demonstration · Not real company data · PKR
        </footer>
      </div>
    </div>
  );
}
