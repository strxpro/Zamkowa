"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useLive } from "@/lib/use-live";
import { logout } from "../actions";
import { nav, type BadgeKey, type NavItem } from "./nav";

type Badges = Record<BadgeKey, number>;

const isActive = (path: string, href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(`${href}/`));

function Count({ n }: { n: number }) {
  if (!n) return null;
  return <span className="tnum grid h-5 min-w-5 place-items-center rounded-full bg-tomato px-1.5 text-[11px] font-bold leading-none text-white">{n > 99 ? "99+" : n}</span>;
}

/**
 * The panel's frame. Phone: a top title, the page, and a bottom tab bar like a native app (the
 * active tab's pill slides between tabs). Desktop: a fixed sidebar. Badge counts refresh every 15 s.
 */
export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  const { data: badges } = useLive<Badges>("/api/admin/badges", 15000);
  useEffect(() => setMore(false), [path]);

  const tabs = nav.filter((n) => n.tab);
  const rest = nav.filter((n) => !n.tab);
  const restActive = rest.some((n) => isActive(path, n.href));
  const restCount = rest.reduce((s, n) => s + (n.badge ? (badges?.[n.badge] ?? 0) : 0), 0);

  const side = (n: NavItem) => {
    const on = isActive(path, n.href);
    return (
      <Link key={n.href} href={n.href} className={`relative flex items-center gap-3 rounded-2xl px-3.5 py-2.5 font-semibold transition-colors ${on ? "text-on-accent" : "text-fg/75 hover:bg-fg/6 hover:text-fg"}`}>
        {on && <motion.span layoutId="side-pill" className="absolute inset-0 rounded-2xl bg-accent" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
        <span className="relative z-10 flex flex-1 items-center gap-3">
          <Icon name={n.icon} size={20} />
          <span className="flex-1">{n.label}</span>
          {n.badge && <Count n={badges?.[n.badge] ?? 0} />}
        </span>
      </Link>
    );
  };

  return (
    <div className="min-h-dvh bg-bg lg:pl-64">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-card/60 p-4 lg:flex">
        <Link href="/admin" className="mb-6 flex items-center gap-3 px-2 pt-2">
          <span className="display grid size-11 place-items-center rounded-t-full rounded-b-xl bg-wine text-2xl text-paper">Z</span>
          <span>
            <span className="display block text-2xl leading-none">Zamkowa</span>
            <span className="text-xs text-muted">panel restauracji</span>
          </span>
        </Link>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">{nav.map(side)}</nav>
        <div className="mt-3 flex gap-2">
          <a href="/" target="_blank" rel="noreferrer" className="btn btn-soft btn-sm flex-1">
            <Icon name="external" size={16} /> Strona
          </a>
          <form action={logout}>
            <button className="btn btn-ghost btn-sm" aria-label="Wyloguj">
              <Icon name="logout" size={16} />
            </button>
          </form>
        </div>
      </aside>

      <div className="mx-auto w-full max-w-6xl px-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">{children}</div>

      {/* phone tab bar */}
      <nav className="glass fixed inset-x-3 bottom-[calc(0.6rem+env(safe-area-inset-bottom))] z-40 flex items-stretch justify-between rounded-[1.6rem] p-1.5 lg:hidden">
        {tabs.map((n) => {
          const on = isActive(path, n.href);
          return (
            <Link key={n.href} href={n.href} className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-[1.2rem] px-1 py-2 text-[11px] font-semibold ${on ? "text-on-accent" : "text-fg/70"}`}>
              {on && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-[1.2rem] bg-accent" transition={{ type: "spring", stiffness: 480, damping: 36 }} />}
              <span className="relative z-10">
                <Icon name={n.icon} size={22} />
                {n.badge && (badges?.[n.badge] ?? 0) > 0 && (
                  <span className="absolute -right-3 -top-1.5">
                    <Count n={badges![n.badge]} />
                  </span>
                )}
              </span>
              <span className="relative z-10 max-w-full truncate">{n.label}</span>
            </Link>
          );
        })}
        <button onClick={() => setMore(true)} className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-[1.2rem] px-1 py-2 text-[11px] font-semibold ${restActive ? "text-on-accent" : "text-fg/70"}`}>
          {restActive && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-[1.2rem] bg-accent" transition={{ type: "spring", stiffness: 480, damping: 36 }} />}
          <span className="relative z-10">
            <Icon name="grid" size={22} />
            {restCount > 0 && (
              <span className="absolute -right-3 -top-1.5">
                <Count n={restCount} />
              </span>
            )}
          </span>
          <span className="relative z-10">Więcej</span>
        </button>
      </nav>

      <Sheet open={more} onClose={() => setMore(false)} title="Więcej">
        <div className="grid grid-cols-3 gap-2.5 pt-2">
          {rest.map((n) => (
            <Link key={n.href} href={n.href} className={`relative flex aspect-square flex-col items-center justify-center gap-2 rounded-3xl text-center text-sm font-semibold transition active:scale-95 ${isActive(path, n.href) ? "bg-accent text-on-accent" : "bg-fg/6"}`}>
              <Icon name={n.icon} size={26} />
              {n.label}
              {n.badge && (badges?.[n.badge] ?? 0) > 0 && (
                <span className="absolute right-2.5 top-2.5">
                  <Count n={badges![n.badge]} />
                </span>
              )}
            </Link>
          ))}
        </div>
        <div className="mt-5 flex gap-2">
          <a href="/" target="_blank" rel="noreferrer" className="btn btn-soft flex-1">
            <Icon name="external" size={18} /> Otwórz stronę
          </a>
          <form action={logout}>
            <button className="btn btn-ghost">
              <Icon name="logout" size={18} /> Wyloguj
            </button>
          </form>
        </div>
      </Sheet>
    </div>
  );
}
