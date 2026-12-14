"use client";
import { AnimatePresence, MotionConfig, motion, useAnimate, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { markRated, OrderGlyph, trackHref, trackValue, useActiveOrder } from "@/components/order/active-order";
import { useCart } from "@/components/order/cart";
import { useCartUi } from "@/components/order/cart-ui";
import { toTop, useAtEnd } from "@/components/mascot/stage";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/fill";
import { telHref } from "@/lib/util";
import "./dock.css";

/**
 * Phone only: the three things a guest came for, always under the thumb — call, book, order.
 * The main button is whatever matters most right now:
 *   the basket, once it holds something (how many pieces, the word, the sum; it opens the basket
 *     sheet, components/order/cart-sheet.tsx, and bumps when something is added);
 *   else "Śledź" with a car and the minutes, while an order placed in this browser is alive
 *     (components/order/active-order.tsx): it leads to the order's tracking page;
 *   else "Oceń zamówienie" after that order was delivered, until it is tapped or a day has passed;
 *   else "Zamów".
 * With a basket and an order on its way, the order keeps a small car button beside the basket.
 *
 * With nothing to show for, the dock stays off the first screen of the home page (the hero has
 * the same buttons there); a basket or an order brings it back. The ordering and the booking page
 * never show it: their own bottom bars are in the same place.
 *
 * At the end of a page (the footer reaches into the screen, components/mascot/stage.ts) the bar
 * shrinks into one round button in the middle, an arrow up: back to the top. Scrolling up turns it
 * into the bar again. On a phone the two are one element that changes shape (a shared layout
 * animation); on a wide screen, where there is no bar, the round button simply pops up.
 * While the bar is on screen `html[data-dock]` is set (the chat button sits above it then); while
 * the phone menu is open (`html[data-menu]`, header.tsx) the bar and the button step down out of sight.
 */
/** the bar leaves downwards; when it turns into the round button it only fades, the shape carries over */
const dockMotion = {
  in: { y: 0, opacity: 1 },
  out: (morph: boolean) => (morph ? { opacity: 0, transition: { duration: 0.16 } } : { y: 110, opacity: 0 }),
};

export function Dock({ phone }: { phone: string }) {
  const { d, href, locale, money } = useI18n();
  const b = d.order.basket;
  const pathname = usePathname();
  const cart = useCart();
  const basket = useCartUi();
  const order = useActiveOrder();
  const reduce = useReducedMotion();
  const [past, setPast] = useState(false);
  const has = cart.ready && cart.count > 0;
  const live = order?.kind === "track" ? order : null;
  const rate = order?.kind === "rate" ? order : null;
  const value = live ? trackValue(live, { min: d.track.eta.min, ready: d.common.cta.trackReady }) : null;
  const home = pathname === `/${locale}`;
  const own = /\/(zamow|rezerwacja)(\/|$)/.test(pathname);
  const show = !own && (!home || past || has || order !== null);
  const main = has ? "basket" : live ? "track" : rate ? "rate" : "order";
  const end = useAtEnd();
  const round = end && !own;
  const bar = show && !round;
  // a phone: the bar exists there, so the round button grows out of it
  const [narrow, setNarrow] = useState(false);
  // the render in which the round button turns back into the bar: the bar then grows out of it
  const wasRound = useRef(round);
  const fromRound = wasRound.current && !round;
  useEffect(() => {
    wasRound.current = round;
  });

  useEffect(() => {
    const on = () => setPast(window.scrollY > window.innerHeight * 0.55);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  // pages pad their end with --dock-h (.safe-bottom) so nothing hides under the bar
  useEffect(() => {
    const phoneWide = matchMedia("(max-width: 767px)");
    const set = () => {
      document.documentElement.style.setProperty("--dock-h", !own && phoneWide.matches ? "4.75rem" : "0px");
      setNarrow(phoneWide.matches);
    };
    set();
    phoneWide.addEventListener("change", set);
    return () => phoneWide.removeEventListener("change", set);
  }, [own]);
  // other things that sit at the bottom of the screen (the chat button) keep above the bar
  useEffect(() => {
    const root = document.documentElement;
    if (bar && narrow) root.dataset.dock = "";
    else delete root.dataset.dock;
    return () => {
      delete root.dataset.dock;
    };
  }, [bar, narrow]);

  // something was added: the basket button answers with a small bump
  const [button, animate] = useAnimate<HTMLButtonElement>();
  const before = useRef<number | null>(null);
  useEffect(() => {
    if (!cart.ready) return;
    const grew = before.current !== null && cart.count > before.current;
    before.current = cart.count;
    if (grew && !reduce && button.current) void animate(button.current, { scale: [1, 1.07, 1] }, { duration: 0.42, ease: [0.22, 1, 0.36, 1] });
  }, [cart.count, cart.ready, reduce, animate, button]);

  const side = "flex min-h-[3.25rem] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[1.2rem] text-[0.72rem] font-semibold active:bg-fg/10";
  // the main button: a tile, a word, a value. The tile's corner follows the button's: 1.2rem − 0.5rem of padding
  const wide = "flex min-h-[3.25rem] w-full min-w-0 items-center gap-2.5 rounded-[1.2rem] bg-accent pl-2 pr-3.5 text-left text-[1rem] font-bold text-on-accent active:scale-[0.98]";
  // on the pale tile the picture is the logo red itself (.text-accent would be the tint for text on the dark bar)
  const tile = "tnum grid h-9 min-w-9 shrink-0 place-items-center rounded-[0.7rem] bg-on-accent px-1 text-[color:var(--accent)]";
  // on the narrowest phones the word and the value stand one over the other; with the car button
  // beside the basket that happens on every phone but the widest
  const words = "flex min-w-0 flex-1 items-baseline justify-between gap-x-2 leading-tight";
  const stack = "max-[359px]:flex-col max-[359px]:items-start";
  const stackCrowded = "max-[429px]:flex-col max-[429px]:items-start";

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence custom={round && narrow}>
        {bar && (
          <motion.nav
            key="bar"
            layoutId={narrow ? "dock" : undefined}
            aria-label="Zamkowa"
            data-theme="ink"
            className="dock fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+0.6rem)] z-40 flex items-stretch gap-1.5 border border-line bg-bg p-1.5 text-fg shadow-[0_18px_50px_-12px_rgb(0_0_0/0.55)] md:hidden"
            style={{ borderRadius: 26 }}
            custom={round && narrow}
            variants={dockMotion}
            initial={fromRound && narrow ? { opacity: 0 } : { y: 110, opacity: 0 }}
            animate="in"
            exit="out"
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
          >
            <a href={telHref(phone)} className={side}>
              <Icon name="phone" size={20} />
              {d.common.cta.call}
            </a>
            {/* with a basket and an order on its way the narrowest phones have no room for the table */}
            <Link href={href("/rezerwacja")} className={`${side} ${has && live ? "max-[359px]:hidden" : ""}`}>
              <Icon name="calendar" size={20} />
              {d.common.cta.reserveShort}
            </Link>
            {has && live && (
              <a href={trackHref(live.token, locale)} aria-label={value ? `${d.common.cta.trackOrder}: ${value}` : d.common.cta.trackOrder} className="relative grid size-[3.25rem] shrink-0 place-items-center rounded-[1.2rem] bg-fg/10 active:bg-fg/20">
                <OrderGlyph type={live.type} size={22} />
                <i aria-hidden className="order-ping" />
              </a>
            )}
            {/* the main button changes with a small pop, so the eye catches what it has become */}
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={main} className={`flex min-w-0 ${main === "order" ? "flex-[1.7]" : main === "basket" ? "flex-[2.6]" : main === "rate" ? "flex-[2.3] max-[359px]:flex-[3]" : "flex-[2.3]"}`} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
                {has ? (
                  <button ref={button} type="button" onClick={basket.show} aria-haspopup="dialog" aria-label={`${b.title}: ${fill(b.pieces, { n: cart.count })}${basket.amount === null ? "" : `, ${money(basket.amount)}`}`} className={wide}>
                    <span className={tile}>
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span key={cart.count} initial={reduce ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={reduce ? { opacity: 0 } : { scale: 0.4, opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 22 }}>
                          {cart.count}
                        </motion.span>
                      </AnimatePresence>
                    </span>
                    <span className={`${words} ${live ? stackCrowded : stack}`}>
                      <span>{b.bar}</span>
                      {basket.amount === null ? <span className={`skeleton h-4 w-11 self-center ${live ? "max-[429px]:self-start" : "max-[359px]:self-start"}`} /> : <span className="tnum whitespace-nowrap">{money(basket.amount)}</span>}
                    </span>
                  </button>
                ) : live ? (
                  <a href={trackHref(live.token, locale)} aria-label={value ? `${d.common.cta.trackOrder}: ${value}` : d.common.cta.trackOrder} className={wide}>
                    <span className={tile}>
                      <OrderGlyph type={live.type} size={23} />
                    </span>
                    <span className={`${words} ${stack}`}>
                      <span>{d.common.cta.track}</span>
                      {value && <span className="tnum whitespace-nowrap">{value}</span>}
                    </span>
                  </a>
                ) : rate ? (
                  <Link href={href(`/opinie?z=${encodeURIComponent(rate.code)}&t=${encodeURIComponent(rate.token)}`)} onClick={() => markRated(rate.code)} className={`${wide} max-[359px]:pr-2.5 max-[359px]:text-[0.94rem]`}>
                    <span className={tile}>
                      <Icon name="star" size={21} />
                    </span>
                    <span className="min-w-0 flex-1 text-balance leading-[1.1]">{d.common.cta.rate}</span>
                  </Link>
                ) : (
                  <Link href={href("/zamow")} className="flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-[1.2rem] bg-accent text-[0.98rem] font-bold text-on-accent active:scale-[0.98]">
                    <Icon name="bag" size={20} />
                    {d.common.cta.orderShort}
                  </Link>
                )}
              </motion.div>
            </AnimatePresence>
          </motion.nav>
        )}
        {round && (
          <motion.button
            key="top"
            type="button"
            layoutId={narrow ? "dock" : undefined}
            onClick={() => toTop(!!reduce)}
            aria-label={d.mascot.toTop}
            data-theme="ink"
            className="dock fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+0.6rem)] z-40 mx-auto grid size-14 place-items-center border border-line bg-bg text-fg shadow-[0_14px_36px_-10px_rgb(0_0_0/0.6)] active:bg-card"
            style={{ borderRadius: 28 }}
            initial={narrow ? { opacity: 0 } : { opacity: 0, scale: 0.5, y: 28 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={narrow ? { opacity: 0, transition: { duration: 0.18 } } : { opacity: 0, scale: 0.5, y: 28 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
          >
            <motion.span layout className="grid place-items-center">
              <Icon name="arrow" size={24} strokeWidth={2.2} style={{ transform: "rotate(-90deg)" }} />
            </motion.span>
          </motion.button>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
