"use client";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n";
import { useCart } from "@/components/order/cart";
import { Icon } from "@/components/ui/icon";
import { telHref } from "@/lib/util";

/**
 * Phone only: the three things a guest came for, always under the thumb — call, book, order.
 * It stays out of the way on the ordering and booking pages (they have their own bottom bar) and
 * on the first screen of the home page (the hero already shows the same buttons).
 */
export function Dock({ phone }: { phone: string }) {
  const { d, href, locale } = useI18n();
  const pathname = usePathname();
  const cart = useCart();
  const [past, setPast] = useState(false);
  const home = pathname === `/${locale}`;
  const own = /\/(zamow|rezerwacja)(\/|$)/.test(pathname);
  const show = !own && (!home || past);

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

  return (
    <AnimatePresence>
      {show && (
        <motion.nav
          aria-label="Zamkowa"
          data-theme="ink"
          className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+0.6rem)] z-40 flex items-stretch gap-1.5 rounded-[1.6rem] border border-line bg-bg/92 p-1.5 text-fg shadow-[0_18px_50px_-12px_rgb(0_0_0/0.55)] backdrop-blur-xl md:hidden"
          initial={{ y: 110, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 110, opacity: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
        >
          <a href={telHref(phone)} className="flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-[1.2rem] text-[0.72rem] font-semibold active:bg-fg/10">
            <Icon name="phone" size={20} />
            {d.common.cta.call}
          </a>
          <Link href={href("/rezerwacja")} className="flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-[1.2rem] text-[0.72rem] font-semibold active:bg-fg/10">
            <Icon name="calendar" size={20} />
            {d.common.cta.reserveShort}
          </Link>
          <Link href={href("/zamow")} className="relative flex min-h-[3.25rem] flex-[1.7] items-center justify-center gap-2 rounded-[1.2rem] bg-accent text-[0.98rem] font-bold text-on-accent active:scale-[0.98]">
            <Icon name="bag" size={20} />
            {d.common.cta.orderShort}
            <AnimatePresence>
              {cart.count > 0 && (
                <motion.span key={cart.count} initial={{ scale: 0.4 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: "spring", stiffness: 500, damping: 18 }} className="tnum grid h-6 min-w-6 place-items-center rounded-full bg-on-accent px-1.5 text-xs font-bold text-accent">
                  {cart.count}
                </motion.span>
              )}
            </AnimatePresence>
          </Link>
        </motion.nav>
      )}
    </AnimatePresence>
  );
}
