"use client";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { markRated, OrderGlyph, trackHref, trackValue, useActiveOrder } from "@/components/order/active-order";
import { useCart } from "@/components/order/cart";
import { useCartActions } from "@/components/order/cart-ui";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/fill";
import { lineEm } from "@/lib/fit";
import { localeNames, locales, type Locale } from "@/lib/i18n";
import { telHref } from "@/lib/util";
import { Logo } from "./logo";

export type OpenInfo = { open: boolean; until?: string; nextDay?: string; nextTime?: string };
export type Social = { href: string; label: string; icon: "instagram" | "facebook" };

/** a page of this visit was opened from another page of the site: "Wróć" can go back in history */
let inner = false;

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

/* the curtain falls like a wall would: it speeds up, hits, gives a little and settles; it goes back
   up on one quick slow-fast-slow curve. What is written on it arrives after, with the same ramp:
   fast up, a long slow settle. */
const DROP = [0.55, 0, 1, 0.45] as const;
const CURTAIN = [0.76, 0, 0.24, 1] as const;
const OUT = [0.16, 1, 0.3, 1] as const;
const IN = [0.5, 0, 0.75, 0] as const;

/**
 * The quick way back on every page but the home page (phones): to the page the guest came from on
 * this site, or home when the page was opened from outside. It is a link to the home page, so it
 * works before the scripts have loaded.
 */
function BackPill({ hidden }: { hidden: boolean }) {
  const { d, href } = useI18n();
  const router = useRouter();
  return (
    <Link
      href={href("/")}
      onClick={(e) => {
        if (!inner || window.history.length < 2) return;
        e.preventDefault();
        router.back();
      }}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      className={`back-pill transition-[opacity,translate] duration-300 ${hidden ? "pointer-events-none -translate-x-2 opacity-0" : ""}`}
    >
      <Icon name="arrowLeft" size={19} />
      <span>{d.common.cta.back}</span>
    </Link>
  );
}

export function Header({ info, phone, address, mapUrl, socials = [] }: { info: OpenInfo; phone: string; address: string; mapUrl: string; socials?: Social[] }) {
  const { d, href, locale } = useI18n();
  const pathname = usePathname();
  const home = pathname === `/${locale}` || pathname === `/${locale}/`;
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
  const first = useRef(true);
  useEffect(() => {
    setMenu(false);
    if (first.current) first.current = false;
    else inner = true;
  }, [pathname]);
  useEffect(() => {
    if (!menu) return;
    const root = document.documentElement;
    root.style.overflow = "hidden";
    // the dock and the chat step aside while the curtain is down
    root.dataset.menu = "";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = "";
      delete root.dataset.menu;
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
  // the longest word of the menu fills the line between its number and its arrow; the rest follow its size
  const menuFit = Math.max(...links.map((l) => lineEm(l.label))) * 1.03;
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
            {/* on a phone the left of the lintel says whether the door is open; on any other page it is the way back */}
            {home ? (
              <div className={`transition-opacity duration-300 lg:hidden ${menu ? "opacity-0" : ""}`}>
                <OpenSign info={info} compact />
              </div>
            ) : (
              <div className="lg:hidden">
                <BackPill hidden={menu} />
              </div>
            )}
            {/* the left half has room to spare on a wide screen; the right half does not */}
            <div className="ml-4 hidden min-[1400px]:block">
              <OpenSign info={info} />
            </div>
          </div>

          <Link href={href("/")} aria-label="Zamkowa — start" className="relative z-[60] flex h-full w-[clamp(8.2rem,32vw,11rem)] items-start justify-center pt-[0.55rem]">
            <Logo tone={menu ? "mono" : "brand"} className={`lintel-logo h-[3.35rem] w-auto lg:h-[3.9rem] ${menu ? "text-white" : ""}`} />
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
                <Link href={href(`/opinie?z=${encodeURIComponent(rate.code)}&t=${encodeURIComponent(rate.token)}`)} onClick={() => markRated(rate.code)} aria-label={d.common.cta.rate} className="btn btn-sm lg:max-xl:!px-3">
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
            {/* the curtain: a wine-red brick wall with battlements on its lower edge, dropped from the lintel */}
            <motion.div
              aria-hidden
              className="absolute inset-x-0 top-0 h-[calc(100%+2.2rem)]"
              variants={{
                shut: { y: "-104%", transition: { duration: 0.5, ease: CURTAIN, delay: 0.12 } },
                open: { y: ["-104%", "1.4%", "-0.5%", "0%"], transition: { duration: 0.78, times: [0, 0.6, 0.82, 1], ease: [DROP, OUT, CURTAIN] } },
              }}
            >
              <div className="wall battlement-down absolute inset-0" />
            </motion.div>
            <div className="relative flex h-full flex-col overflow-y-auto">
              <nav className="wrap flex flex-1 flex-col justify-center pb-5 pt-[calc(var(--header-h)+1.5rem)]" aria-label="Zamkowa">
                <ul>
                  {links.map((l, i) => {
                    const on = l.href === current;
                    return (
                      <li key={l.href} className="relative">
                        <Link href={l.href} onClick={() => setMenu(false)} aria-current={on ? "page" : undefined} className="menu-link group flex items-center gap-3.5 py-[0.18rem]">
                          <motion.span className="tnum w-6 shrink-0 self-start pt-[0.9em] text-[0.78rem] font-semibold" variants={{ shut: { opacity: 0, transition: { duration: 0.12 } }, open: { opacity: 0.6, transition: { duration: 0.5, delay: 0.5 + i * 0.06 } } }}>
                            {String(i + 1).padStart(2, "0")}
                          </motion.span>
                          {/* the word comes up from behind its own baseline: fast, then a long slow settle */}
                          <span className="-my-[0.08em] block min-w-0 flex-1 overflow-hidden py-[0.08em]">
                            <motion.span
                              className={`display block !leading-[0.98] ${on ? "display-accent" : ""}`}
                              style={{ fontSize: `min(5.4rem, calc((100vw - 2 * var(--pad) - 6.4rem) / ${menuFit.toFixed(3)}))` }}
                              variants={{
                                shut: { y: "112%", transition: { duration: 0.24, ease: IN, delay: (links.length - 1 - i) * 0.025 } },
                                open: { y: ["112%", "-7%", "0%"], transition: { duration: 1, times: [0, 0.3, 1], ease: [OUT, CURTAIN], delay: 0.34 + i * 0.06 } },
                              }}
                            >
                              {l.label}
                            </motion.span>
                          </span>
                          <motion.span className="menu-link-arrow grid size-11 shrink-0 place-items-center rounded-full" variants={{ shut: { opacity: 0, scale: 0.6, transition: { duration: 0.12 } }, open: { opacity: 1, scale: 1, transition: { type: "spring", stiffness: 420, damping: 22, delay: 0.56 + i * 0.06 } } }}>
                            <Icon name={on ? "arrow" : "arrowUpRight"} size={22} />
                          </motion.span>
                        </Link>
                        <motion.span aria-hidden className="block h-px origin-left bg-line" variants={{ shut: { scaleX: 0, transition: { duration: 0.18 } }, open: { scaleX: 1, transition: { duration: 0.9, ease: OUT, delay: 0.4 + i * 0.06 } } }} />
                      </li>
                    );
                  })}
                </ul>
              </nav>

              <motion.div className="wrap grid grid-cols-[minmax(0,1fr)] gap-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]" variants={{ shut: { opacity: 0, y: 12, transition: { duration: 0.16 } }, open: { opacity: 1, y: 0, transition: { duration: 0.7, ease: OUT, delay: 0.7 } } }}>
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
                <a href={telHref(phone)} className="btn btn-lg btn-block">
                  <Icon name="phone" size={20} />
                  <span className="tnum">{phone}</span>
                </a>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {socials.map((x) => (
                      <a key={x.href} href={x.href} target="_blank" rel="noopener noreferrer" aria-label={x.label} title={x.label} className="social-btn grid size-11 place-items-center rounded-full">
                        <Icon name={x.icon} size={21} />
                      </a>
                    ))}
                  </div>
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
