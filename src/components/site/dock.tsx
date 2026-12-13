"use client";
import { AnimatePresence, MotionConfig, motion, useAnimate, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { useCart } from "@/components/order/cart";
import { useCartUi } from "@/components/order/cart-ui";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/fill";
import { telHref } from "@/lib/util";

/**
 * Phone only: the three things a guest came for, always under the thumb — call, book, order.
 * Once the basket holds something, the main button is the basket: how many pieces, the word, the
 * sum of the dishes. It opens the basket sheet (components/order/cart-sheet.tsx) and bumps when
 * something is added.
 *
 * With an empty basket the dock stays off the first screen of the home page (the hero shows the
 * same buttons there); a basket brings it back, and the hero hides its own pair under it. The
 * ordering and the booking page never show it: their own bottom bars are in the same place.
 */
export function Dock({ phone }: { phone: string }) {
  const { d, href, locale, money } = useI18n();
  const b = d.order.basket;
  const pathname = usePathname();
  const cart = useCart();
  const basket = useCartUi();
  const reduce = useReducedMotion();
  const [past, setPast] = useState(false);
  const has = cart.ready && cart.count > 0;
  const home = pathname === `/${locale}`;
  const own = /\/(zamow|rezerwacja)(\/|$)/.test(pathname);
  const show = !own && (!home || past || has);

  useEffect(() => {
    const on = () => setPast(window.scrollY > window.innerHeight * 0.55);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  // pages pad their end with --dock-h (.safe-bottom) so nothing hides under the bar
  useEffect(() => {
    const phoneWide = matchMedia("(max-width: 767px)");
    const set = () => document.documentElement.style.setProperty("--dock-h", !own && phoneWide.matches ? "4.75rem" : "0px");
    set();
    phoneWide.addEventListener("change", set);
    return () => phoneWide.removeEventListener("change", set);
  }, [own]);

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

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {show && (
          <motion.nav
            aria-label="Zamkowa"
            data-theme="ink"
            className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+0.6rem)] z-40 flex items-stretch gap-1.5 rounded-[1.6rem] border border-line bg-bg p-1.5 text-fg shadow-[0_18px_50px_-12px_rgb(0_0_0/0.55)] md:hidden"
            initial={{ y: 110, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 110, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
          >
            <a href={telHref(phone)} className={side}>
              <Icon name="phone" size={20} />
              {d.common.cta.call}
            </a>
            <Link href={href("/rezerwacja")} className={side}>
              <Icon name="calendar" size={20} />
              {d.common.cta.reserveShort}
            </Link>
            {has ? (
              // the number sits in a tile whose corner follows the button's: 1.2rem − 0.5rem of padding
              <button ref={button} type="button" onClick={basket.show} aria-haspopup="dialog" aria-label={`${b.title}: ${fill(b.pieces, { n: cart.count })}${basket.amount === null ? "" : `, ${money(basket.amount)}`}`} className="flex min-h-[3.25rem] min-w-0 flex-[2.6] items-center gap-2.5 rounded-[1.2rem] bg-accent pl-2 pr-3.5 text-left text-[1rem] font-bold text-on-accent active:scale-[0.98]">
                <span className="tnum grid h-9 min-w-9 shrink-0 place-items-center rounded-[0.7rem] bg-on-accent px-1 text-accent">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span key={cart.count} initial={reduce ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={reduce ? { opacity: 0 } : { scale: 0.4, opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 22 }}>
                      {cart.count}
                    </motion.span>
                  </AnimatePresence>
                </span>
                {/* on the narrowest phones the word and the sum stand one over the other */}
                <span className="flex min-w-0 flex-1 items-baseline justify-between gap-x-2 leading-tight max-[359px]:flex-col max-[359px]:items-start">
                  <span>{b.bar}</span>
                  {basket.amount === null ? <span className="skeleton h-4 w-11 self-center max-[359px]:self-start" /> : <span className="tnum whitespace-nowrap">{money(basket.amount)}</span>}
                </span>
              </button>
            ) : (
              <Link href={href("/zamow")} className="flex min-h-[3.25rem] flex-[1.7] items-center justify-center gap-2 rounded-[1.2rem] bg-accent text-[0.98rem] font-bold text-on-accent active:scale-[0.98]">
                <Icon name="bag" size={20} />
                {d.common.cta.orderShort}
              </Link>
            )}
          </motion.nav>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
