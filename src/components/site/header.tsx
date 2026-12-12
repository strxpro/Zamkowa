"use client";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n";
import { useCart } from "@/components/order/cart";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/fill";
import { localeNames, locales, type Locale } from "@/lib/i18n";
import { telHref } from "@/lib/util";
import { Logo } from "./logo";

export type OpenInfo = { open: boolean; until?: string; nextDay?: string; nextTime?: string };

/** Remember the language picked by hand (the proxy reads this cookie on the next visit). */
const rememberLocale = (l: Locale) => {
  document.cookie = `zk_lang=${l}; path=/; max-age=31536000; samesite=lax`;
};

/**
 * Open or closed, as the little enamel sign that hangs in a shop door: it swings once when it
 * appears. `compact` (phone header) stacks the word over the hour.
 */
export function OpenSign({ info, compact, className = "" }: { info: OpenInfo; compact?: boolean; className?: string }) {
  const { d } = useI18n();
  const until = fill(d.common.open.until, { time: info.until ?? "" });
  const full = info.open ? `${d.common.open.now} ${until}` : info.nextTime ? `${d.common.open.closed} · ${fill(d.common.open.opensAt, { day: info.nextDay ?? "", time: info.nextTime })}` : d.common.open.closed;
  const when = info.open ? until : info.nextTime ? `${info.nextDay ?? ""} ${info.nextTime}`.trim() : "";
  return (
    <span className={`open-sign ${info.open ? "is-open" : ""} ${compact ? "is-compact" : ""} ${className}`} title={full}>
      <span className="sr-only">{full}</span>
      <span aria-hidden className="open-sign-plate">
        <b>{info.open ? d.common.open.now : d.common.open.closed}</b>
        {when && <span className="tnum">{when}</span>}
      </span>
    </span>
  );
}

export function LangSwitch({ className = "" }: { className?: string }) {
  const { locale, d } = useI18n();
  const pathname = usePathname();
  const rest = pathname.replace(/^\/(pl|en|it)(?=\/|$)/, "");
  return (
    <div role="group" aria-label={d.common.lang.label} className={`inline-flex items-center rounded-full border border-line p-0.5 text-[0.8rem] font-semibold uppercase tracking-wide ${className}`}>
      {locales.map((l) => (
        <Link key={l} href={`/${l}${rest}`} hrefLang={l} title={localeNames[l]} onClick={() => rememberLocale(l)} aria-current={l === locale ? "true" : undefined} className={`rounded-full px-2.5 py-1.5 transition-colors ${l === locale ? "bg-fg text-bg" : "text-muted hover:text-fg"}`}>
          {l}
        </Link>
      ))}
    </div>
  );
}

export function Header({ info, phone }: { info: OpenInfo; phone: string }) {
  const { d, href } = useI18n();
  const pathname = usePathname();
  const cart = useCart();
  const [menu, setMenu] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => {
    document.documentElement.style.overflow = menu ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [menu]);

  const links = [
    { href: href("/menu"), label: d.common.nav.menu },
    { href: href("/rezerwacja"), label: d.common.nav.reserve },
    { href: href("/zamow"), label: d.common.nav.order },
    { href: href("/opinie"), label: d.common.nav.reviews },
    { href: `${href("/")}#kontakt`, label: d.common.nav.contact },
  ];
  const active = (to: string) => pathname === to || pathname.startsWith(`${to}/`);
  const current = links.find((l) => active(l.href))?.href ?? null;
  // the red brick under the links: it sits under the current page and slides to the link being pointed at
  const marked = hover ?? current;

  const navLink = (l: { href: string; label: string }) => (
    <Link key={l.href} href={l.href} onPointerEnter={() => setHover(l.href)} onFocus={() => setHover(l.href)} aria-current={l.href === current ? "page" : undefined} className="relative px-3.5 py-2.5 text-[0.95rem] font-semibold tracking-[-0.01em] xl:px-4">
      {l.label}
      {marked === l.href && <motion.span layoutId="nav-brick" className="absolute inset-x-3 bottom-0.5 h-[5px] rounded-[2px] bg-accent xl:inset-x-3.5" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
    </Link>
  );

  return (
    <>
      <header data-theme={menu ? "wine" : "paper"} className="fixed inset-x-0 top-0 z-50 h-[var(--header-h)] text-fg">
        {/* the lintel: a plaster beam with a row of merlons hanging under it and the sign plate in the
            middle. It is one silhouette, so it throws one shadow on the wall below. */}
        <div aria-hidden className={`lintel ${menu ? "is-up" : ""}`}>
          <div className="lintel-beam wall" />
          <div className="lintel-teeth wall" />
          <div className="lintel-plate wall" />
        </div>

        <div className="wrap relative grid h-full grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex min-w-0 items-center">
            <nav className="hidden items-center lg:flex" aria-label="Zamkowa" onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}>
              {links.slice(0, 3).map(navLink)}
            </nav>
            <div className="lg:hidden">
              <OpenSign info={info} compact />
            </div>
          </div>

          <Link href={href("/")} aria-label="Zamkowa — start" className={`relative z-[60] flex h-full w-[clamp(8.2rem,32vw,11rem)] items-start justify-center pt-[0.55rem]`}>
            <Logo tone={menu ? "mono" : "brand"} className={`h-[3.35rem] w-auto lg:h-[3.9rem] ${menu ? "text-white" : ""}`} />
          </Link>

          <div className="flex min-w-0 items-center justify-end gap-2.5">
            <nav className="hidden items-center lg:flex" aria-label="Zamkowa" onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}>
              {links.slice(3).map(navLink)}
            </nav>
            <div className="hidden 2xl:block">
              <OpenSign info={info} />
            </div>
            <div className="hidden md:block">
              <LangSwitch />
            </div>
            <div className="hidden md:block">
              <Link href={href("/zamow")} className="btn btn-sm">
                <Icon name="bag" size={18} />
                {d.common.cta.orderShort}
                {cart.count > 0 && <span className="tnum -mr-1 grid h-5 min-w-5 place-items-center rounded-full bg-on-accent px-1 text-[0.7rem] font-bold text-accent">{cart.count}</span>}
              </Link>
            </div>
            <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-label={menu ? d.common.cta.close : d.common.nav.menu} className={`relative z-[60] grid h-11 w-11 place-items-center rounded-full transition-colors lg:hidden ${menu ? "bg-white/15 text-white" : "bg-accent text-on-accent"}`}>
              <span className="relative block h-3.5 w-5">
                <span className={`absolute left-0 top-0 h-0.5 w-full rounded bg-current transition-transform duration-500 ease-[var(--ease-expo)] ${menu ? "translate-y-[6px] rotate-45" : ""}`} />
                <span className={`absolute bottom-0 left-0 h-0.5 w-full rounded bg-current transition-transform duration-500 ease-[var(--ease-expo)] ${menu ? "-translate-y-[6px] -rotate-45" : ""}`} />
              </span>
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {menu && (
          <motion.div
            data-theme="wine"
            data-lenis-prevent
            className="wall fixed inset-0 z-40 flex flex-col overflow-y-auto text-fg lg:hidden"
            initial={{ clipPath: "circle(0% at calc(100% - 2.6rem) 2.1rem)" }}
            animate={{ clipPath: "circle(150% at calc(100% - 2.6rem) 2.1rem)" }}
            exit={{ clipPath: "circle(0% at calc(100% - 2.6rem) 2.1rem)" }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          >
            <nav className="wrap flex flex-1 flex-col justify-center gap-1 pb-6 pt-[calc(var(--header-h)+1.5rem)]">
              {links.map((l, i) => (
                <motion.div key={l.href} initial={{ opacity: 0, y: 36 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 + i * 0.06, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>
                  <Link href={l.href} onClick={() => setMenu(false)} className="display flex items-baseline justify-between border-b border-line py-3 text-[clamp(2.6rem,13vw,4.5rem)]">
                    {l.label}
                    <Icon name="arrowUpRight" size={30} className="opacity-60" />
                  </Link>
                </motion.div>
              ))}
            </nav>
            <motion.div className="wrap flex flex-col gap-5 pb-[calc(env(safe-area-inset-bottom,0px)+1.75rem)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
              <OpenSign info={info} className="self-start" />
              <div className="flex items-center justify-between gap-3">
                <a href={telHref(phone)} className="btn btn-lg flex-1">
                  <Icon name="phone" size={20} />
                  {d.common.cta.call}
                </a>
                <LangSwitch />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
