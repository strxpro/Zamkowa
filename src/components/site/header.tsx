"use client";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n";
import { markRated, OrderGlyph, trackHref, trackValue, useActiveOrder } from "@/components/order/active-order";
import { useCart } from "@/components/order/cart";
import { useCartActions } from "@/components/order/cart-ui";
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
 * Open or closed, said plainly: a small brick in green or red, the word, and the hour that matters
 * (until when, or when the door opens again). `compact` (phone header) stacks the word over the hour.
 */
export function OpenSign({ info, compact, className = "" }: { info: OpenInfo; compact?: boolean; className?: string }) {
  const { d } = useI18n();
  const until = fill(d.common.open.until, { time: info.until ?? "" });
  const full = info.open ? `${d.common.open.now} ${until}` : info.nextTime ? `${d.common.open.closed} · ${fill(d.common.open.opensAt, { day: info.nextDay ?? "", time: info.nextTime })}` : d.common.open.closed;
  const when = info.open ? until : info.nextTime ? `${info.nextDay ?? ""} ${info.nextTime}`.trim() : "";
  return (
    <span className={`open-status ${info.open ? "is-open" : ""} ${compact ? "is-compact" : ""} ${className}`} title={full}>
      <span className="sr-only">{full}</span>
      <span aria-hidden className="open-status-word">
        <i />
        {info.open ? d.common.open.now : d.common.open.closed}
      </span>
      {when && (
        <span aria-hidden className="open-status-when tnum">
          {when}
        </span>
      )}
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

/* the curtain comes down and goes up on one slow-fast-slow curve; what is written on it arrives after */
const CURTAIN = [0.76, 0, 0.24, 1] as const;
const OUT = [0.16, 1, 0.3, 1] as const;
const IN = [0.5, 0, 0.75, 0] as const;

export function Header({ info, phone, address, mapUrl }: { info: OpenInfo; phone: string; address: string; mapUrl: string }) {
  const { d, href, locale } = useI18n();
  const pathname = usePathname();
  const cart = useCart();
  const basket = useCartActions();
  // an order placed in this browser: "Śledź" while it is alive, "Oceń zamówienie" once it is there
  const order = useActiveOrder();
  const live = order?.kind === "track" ? order : null;
  const rate = order?.kind === "rate" ? order : null;
  const liveValue = live ? trackValue(live, { min: d.track.eta.min, ready: d.common.cta.trackReady }) : null;
  const liveLabel = liveValue ? `${d.common.cta.trackOrder}: ${liveValue}` : d.common.cta.trackOrder;
  const [menu, setMenu] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => {
    if (!menu) return;
    document.documentElement.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", onKey);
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
      {marked === l.href && <motion.span layoutId="nav-brick" className="absolute inset-x-3.5 bottom-1 h-[3px] rounded-[1px] bg-accent xl:inset-x-4" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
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
            <div className={`transition-opacity duration-300 lg:hidden ${menu ? "opacity-0" : ""}`}>
              <OpenSign info={info} compact />
            </div>
            {/* the left half has room to spare on a wide screen; the right half does not */}
            <div className="ml-4 hidden min-[1400px]:block">
              <OpenSign info={info} />
            </div>
          </div>

          <Link href={href("/")} aria-label="Zamkowa — start" className="relative z-[60] flex h-full w-[clamp(8.2rem,32vw,11rem)] items-start justify-center pt-[0.55rem]">
            <Logo tone={menu ? "mono" : "brand"} className={`h-[3.35rem] w-auto lg:h-[3.9rem] ${menu ? "text-white" : ""}`} />
          </Link>

          <div className="flex min-w-0 items-center justify-end gap-3">
            <nav className="hidden items-center lg:flex" aria-label="Zamkowa" onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}>
              {links.slice(3).map(navLink)}
            </nav>
            {/* below 1024 the languages live in the menu: beside the logo there is room for the button and the pill only */}
            <div className="hidden lg:block">
              <LangSwitch />
            </div>
            <div className="hidden items-center gap-2 md:flex">
              {/* between 1024 and 1280 the links, the languages and a worded button do not fit beside the logo */}
              {cart.ready && cart.count > 0 ? (
                <>
                  {/* an order on its way keeps its car beside the basket, which gives up its word for it (the right
                      half of the lintel is full: "Carrello" and a car do not fit at any width); between 1024 and 1280
                      there is no room for the car either */}
                  {live && (
                    <a href={trackHref(live.token, locale)} aria-label={liveLabel} title={liveLabel} className="btn btn-sm btn-soft relative !w-10 !px-0 lg:max-xl:!hidden">
                      <OrderGlyph type={live.type} size={19} />
                      <i aria-hidden className="order-ping !right-1 !top-1" />
                    </a>
                  )}
                  {/* with something in it the button is the basket: it opens the sheet (components/order/cart-sheet.tsx) */}
                  <button type="button" onClick={basket.show} aria-haspopup="dialog" aria-label={`${d.order.basket.title}: ${fill(d.order.basket.pieces, { n: cart.count })}`} className={`btn btn-sm ${live ? "!px-3" : "lg:max-xl:!px-3"}`}>
                    <Icon name="bag" size={18} />
                    <span className={live ? "hidden" : "lg:max-xl:hidden"}>{d.order.basket.bar}</span>
                    <span className="tnum -mr-1 grid h-5 min-w-5 place-items-center rounded-full bg-on-accent px-1 text-[0.7rem] font-bold text-accent">{cart.count}</span>
                  </button>
                </>
              ) : live ? (
                // the minutes are the news: on a narrow tablet they stay and the word goes; between 1024 and 1280 only the car fits
                <a href={trackHref(live.token, locale)} aria-label={liveLabel} title={liveLabel} className="btn btn-sm lg:max-xl:!px-3">
                  <OrderGlyph type={live.type} size={19} />
                  <span className={liveValue ? "max-[819px]:hidden lg:max-xl:hidden" : "lg:max-xl:hidden"}>{d.common.cta.track}</span>
                  {liveValue && <span className="tnum -mr-1 grid h-5 place-items-center whitespace-nowrap rounded-full bg-on-accent px-1.5 text-[0.7rem] font-bold text-accent lg:max-xl:hidden">{liveValue}</span>}
                </a>
              ) : rate ? (
                <Link href={href(`/opinie?z=${encodeURIComponent(rate.code)}`)} onClick={() => markRated(rate.code)} aria-label={d.common.cta.rate} className="btn btn-sm lg:max-xl:!px-3">
                  <Icon name="star" size={18} />
                  <span className="max-[1399px]:hidden">{d.common.cta.rate}</span>
                  <span className="lg:max-xl:hidden min-[1400px]:hidden">{d.common.cta.rateShort}</span>
                </Link>
              ) : (
                <Link href={href("/zamow")} aria-label={d.common.cta.order} className="btn btn-sm lg:max-xl:!px-3">
                  <Icon name="bag" size={18} />
                  <span className="lg:max-xl:hidden">{d.common.cta.orderShort}</span>
                </Link>
              )}
            </div>
            <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-controls="site-nav" aria-label={menu ? d.common.cta.close : d.common.nav.menu} className={`menu-btn relative z-[60] lg:hidden ${menu ? "is-open" : ""}`}>
              <span aria-hidden className="menu-btn-word">
                {d.common.nav.menu}
              </span>
              <span aria-hidden className="menu-btn-lines">
                <i />
                <i />
              </span>
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {menu && (
          <motion.div key="nav" id="site-nav" data-theme="wine" data-lenis-prevent className="fixed inset-0 z-40 text-fg lg:hidden" initial="shut" animate="open" exit="shut">
            <motion.div aria-hidden className="wall absolute inset-0" variants={{ shut: { y: "-101%", transition: { duration: 0.6, ease: CURTAIN, delay: 0.1 } }, open: { y: 0, transition: { duration: 0.7, ease: CURTAIN } } }} />
            <div className="relative flex h-full flex-col overflow-y-auto">
              <nav className="wrap flex flex-1 flex-col justify-center pb-5 pt-[calc(var(--header-h)+1.75rem)]" aria-label="Zamkowa">
                <ul>
                  {links.map((l, i) => {
                    const on = l.href === current;
                    return (
                      <li key={l.href} className="relative">
                        <Link href={l.href} onClick={() => setMenu(false)} aria-current={on ? "page" : undefined} className="group flex items-baseline gap-3.5 py-[0.3rem]">
                          <motion.span className="tnum w-6 shrink-0 text-[0.78rem] font-semibold" variants={{ shut: { opacity: 0, transition: { duration: 0.15 } }, open: { opacity: 0.6, transition: { duration: 0.6, delay: 0.42 + i * 0.07 } } }}>
                            {String(i + 1).padStart(2, "0")}
                          </motion.span>
                          {/* the word rises from behind its own baseline */}
                          <span className="-my-[0.1em] block min-w-0 flex-1 overflow-hidden py-[0.1em]">
                            <motion.span className={`display block text-[clamp(2.7rem,13.5vw,4.6rem)] leading-[1.04] ${on ? "display-accent" : ""}`} variants={{ shut: { y: "118%", transition: { duration: 0.28, ease: IN } }, open: { y: 0, transition: { duration: 0.85, ease: OUT, delay: 0.24 + i * 0.07 } } }}>
                              {l.label}
                            </motion.span>
                          </span>
                          <motion.span className="self-center" variants={{ shut: { opacity: 0, x: -10, transition: { duration: 0.15 } }, open: { opacity: on ? 1 : 0.45, x: 0, transition: { duration: 0.6, ease: OUT, delay: 0.46 + i * 0.07 } } }}>
                            <Icon name={on ? "arrow" : "arrowUpRight"} size={26} />
                          </motion.span>
                        </Link>
                        <motion.span aria-hidden className="block h-px origin-left bg-line" variants={{ shut: { scaleX: 0, transition: { duration: 0.2 } }, open: { scaleX: 1, transition: { duration: 0.9, ease: OUT, delay: 0.3 + i * 0.07 } } }} />
                      </li>
                    );
                  })}
                </ul>
              </nav>

              <motion.div className="wrap grid grid-cols-[minmax(0,1fr)] gap-5 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]" variants={{ shut: { opacity: 0, y: 12, transition: { duration: 0.18 } }, open: { opacity: 1, y: 0, transition: { duration: 0.7, ease: OUT, delay: 0.62 } } }}>
                <div className="grid grid-cols-2 gap-4 text-[0.95rem] leading-snug">
                  <a href={mapUrl} target="_blank" rel="noreferrer" className="block">
                    <span className="eyebrow block text-muted">{d.common.footer.find}</span>
                    <span className="mt-1.5 block font-semibold">{address}</span>
                  </a>
                  <div>
                    <span className="eyebrow block text-muted">{d.common.open.hours}</span>
                    <OpenSign info={info} compact className="mt-2" />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <a href={telHref(phone)} className="btn btn-lg min-w-0 flex-1 basis-[13rem]">
                    <Icon name="phone" size={20} />
                    <span className="tnum truncate">{phone}</span>
                  </a>
                  <LangSwitch />
                </div>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
