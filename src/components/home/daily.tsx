"use client";
import { Accent } from "@/components/ui/accent";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/components/i18n";
import { DishZoom, type Zoomed } from "@/components/menu/dish-zoom";
import { useCart } from "@/components/order/cart";
import { DishThumb } from "@/components/site/dish-art";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { fill } from "@/lib/fill";
import type { MenuItem } from "@/lib/types";

export type DayPick = { date: string; label: string; item: MenuItem };

/**
 * "Codziennie coś innego": the next seven days, each with its own recommended dish, as a grid of
 * two columns (four on wide screens). Today's dish is the big card. Tapping a picture enlarges it.
 */
export function Daily({ days }: { days: DayPick[] }) {
  const { d, t, money, href } = useI18n();
  const cart = useCart();
  const toast = useToast();
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);

  const add = (item: MenuItem, variantId = item.variants?.[0]?.id, qty = 1) => {
    cart.add(item.id, variantId, qty);
    toast(fill(d.menu.added, { name: t(item.name) }), { icon: "check" });
  };

  return (
    <section data-theme="paper" className="section">
      <div className="wrap">
        <p className="eyebrow text-accent" data-reveal>
          {d.home.daily.eyebrow}
        </p>
        <h2 className="display t-1 mt-3 max-w-[14ch]" data-reveal>
          <Accent>{d.home.daily.title}</Accent>
        </h2>

        <ul className="mt-16 grid grid-cols-2 gap-x-3 gap-y-14 md:mt-20 md:gap-x-5 lg:grid-cols-4">
          {days.map(({ date, label, item }, i) => {
            const today = i === 0;
            const can = item.orderable && item.available;
            return (
              <motion.li
                key={date}
                data-theme={today ? "wine" : "cream"}
                className={`card relative flex !rounded-[1.6rem] !bg-bg text-fg ${today ? "col-span-2 flex-row items-center gap-3 p-4 lg:row-span-2 lg:flex-col lg:items-stretch lg:p-6" : "flex-col p-3.5 md:p-5"}`}
                initial={{ opacity: 0, y: 36 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "0px 0px -8% 0px" }}
                transition={{ type: "spring", stiffness: 120, damping: 20, delay: (i % 2) * 0.06 }}
              >
                {/* the dish stands out of its card; tap it to see it big */}
                <button type="button" onClick={(e) => setZoomed({ item, from: e.currentTarget })} aria-label={`${d.menu.details}: ${t(item.name)}`} className={`relative shrink-0 transition-transform duration-500 ease-[var(--ease-expo)] active:scale-95 ${today ? "-my-8 -ml-1 aspect-square w-[44%] lg:mx-auto lg:-mt-14 lg:mb-0 lg:w-[80%]" : "mx-auto -mt-12 aspect-square w-[88%]"}`}>
                  <DishThumb item={item} sizes={today ? "(max-width: 1023px) 46vw, 380px" : "(max-width: 1023px) 40vw, 240px"} className="h-full w-full drop-shadow-[7px_14px_12px_rgb(20_10_10/0.4)]" />
                </button>

                <div className={`flex min-w-0 flex-1 flex-col ${today ? "lg:mt-5" : "mt-3"}`}>
                  <span className={`chip self-start ${today ? "chip-accent" : ""}`}>{label}</span>
                  <h3 className={`display mt-2.5 [overflow-wrap:anywhere] ${today ? "text-[clamp(1.45rem,7.6vw,1.9rem)] leading-[0.98] lg:text-[2.6rem]" : "text-[1.3rem] leading-[1.05] md:text-[1.6rem]"}`}>{t(item.name)}</h3>
                  {today && <p className="mt-2 line-clamp-2 text-muted lg:line-clamp-3 lg:text-lg">{t(item.description)}</p>}
                  <div className={`mt-auto flex items-center justify-between gap-2 ${today ? "flex-wrap gap-y-2.5 pt-3 lg:pt-6" : "pt-3"}`}>
                    <p className={`tnum display leading-none ${today ? "text-[1.7rem] lg:text-[2.2rem]" : "text-[1.25rem] md:text-[1.5rem]"}`}>
                      {item.variants?.length ? <span className="mr-1 font-sans text-[0.8rem] font-medium text-muted">{d.common.from}</span> : null}
                      {money(item.price)}
                    </p>
                    {can ? (
                      <button type="button" onClick={() => add(item)} aria-label={`${d.common.cta.add}: ${t(item.name)}`} className={today ? "btn btn-sm" : "grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-transform active:scale-90"}>
                        <Icon name="plus" size={18} />
                        {today && d.common.cta.add}
                      </button>
                    ) : (
                      <Link href={`${href("/menu")}#${item.id}`} aria-label={d.common.cta.more} className="grid size-11 shrink-0 place-items-center rounded-full border border-line">
                        <Icon name="arrow" size={18} />
                      </Link>
                    )}
                  </div>
                </div>
              </motion.li>
            );
          })}
          <li className="col-span-2 lg:col-span-2">
            <Link href={href("/menu")} data-theme="ink" className="card group flex h-full min-h-24 items-center justify-between gap-4 !rounded-[1.6rem] !bg-bg p-5 text-fg md:p-7">
              <span className="display t-2">{d.home.cats.all}</span>
              <Icon name="arrowUpRight" size={40} className="shrink-0 transition-transform duration-500 group-hover:-translate-y-1 group-hover:translate-x-1" />
            </Link>
          </li>
        </ul>
      </div>
      <DishZoom zoomed={zoomed} onClose={() => setZoomed(null)} onAdd={add} />
    </section>
  );
}
