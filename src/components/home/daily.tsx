"use client";
import { motion } from "motion/react";
import Link from "next/link";
import { useRef } from "react";
import { useI18n } from "@/components/i18n";
import { useCart } from "@/components/order/cart";
import { DishThumb } from "@/components/site/dish-art";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import type { MenuItem } from "@/lib/types";

export type DayPick = { date: string; label: string; item: MenuItem };

/** "Codziennie coś innego": the next seven days, each with its own recommended dish. */
export function Daily({ days }: { days: DayPick[] }) {
  const { d, t, money, href } = useI18n();
  const cart = useCart();
  const toast = useToast();
  const rail = useRef<HTMLDivElement>(null);
  const step = (dir: 1 | -1) => rail.current?.scrollBy({ left: dir * Math.min(rail.current.clientWidth * 0.8, 520), behavior: "smooth" });

  return (
    <section data-theme="paper" className="section overflow-hidden">
      <div className="wrap flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="eyebrow text-accent" data-reveal>
            {d.home.daily.eyebrow}
          </p>
          <h2 className="display display-morph t-1 mt-3" data-reveal>
            {d.home.daily.title}
          </h2>
          <p className="lead mt-5 text-muted" data-reveal>
            {d.home.daily.lead}
          </p>
        </div>
        <div className="hidden gap-2 md:flex">
          <button type="button" onClick={() => step(-1)} aria-label={d.common.cta.back} className="grid h-14 w-14 place-items-center rounded-full border border-line transition-colors hover:bg-fg hover:text-bg">
            <Icon name="arrow" size={22} className="rotate-180" />
          </button>
          <button type="button" onClick={() => step(1)} aria-label={d.common.cta.next} className="grid h-14 w-14 place-items-center rounded-full border border-line transition-colors hover:bg-fg hover:text-bg">
            <Icon name="arrow" size={22} />
          </button>
        </div>
      </div>

      <div ref={rail} className="no-scrollbar mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth scroll-px-[var(--pad)] px-[var(--pad)] pb-4 md:mt-14 md:gap-6 lg:scroll-px-[max(var(--pad),calc((100vw-82rem)/2+var(--pad)))] lg:px-[max(var(--pad),calc((100vw-82rem)/2+var(--pad)))]" data-lenis-prevent-touch>
        {days.map(({ date, label, item }, i) => {
          const today = i === 0;
          return (
            <motion.article
              key={date}
              data-theme={today ? "wine" : "cream"}
              className={`group relative flex shrink-0 snap-start flex-col rounded-[2rem] bg-bg p-5 text-fg ${today ? "w-[82vw] max-w-[25rem]" : "w-[70vw] max-w-[20rem]"}`}
              initial={{ opacity: 0, y: 50, rotate: 2.5 }}
              whileInView={{ opacity: 1, y: 0, rotate: 0 }}
              viewport={{ once: true, margin: "0px -10% 0px 0px" }}
              transition={{ type: "spring", stiffness: 90, damping: 16, delay: Math.min(i, 3) * 0.07 }}
            >
              <div className="flex items-center justify-between">
                <span className={`chip ${today ? "chip-accent" : ""}`}>{label}</span>
                {item.variants?.length ? <span className="text-sm font-medium text-muted">{item.variants.map((v) => t(v.label)).join(" · ")}</span> : item.size ? <span className="text-sm font-medium text-muted">{item.size}</span> : null}
              </div>

              {/* the frame morphs from a castle window into a full plate when the card is touched */}
              <div className="relative mx-auto mt-5 aspect-square w-full overflow-hidden rounded-[999px_999px_1.5rem_1.5rem] bg-card transition-[border-radius] duration-700 ease-[var(--ease-expo)] group-hover:rounded-[50%] group-active:rounded-[50%]">
                <div className="absolute inset-[7%] transition-transform duration-[1.2s] ease-[var(--ease-expo)] group-hover:rotate-[28deg] group-hover:scale-105">
                  <DishThumb item={item} className="h-full w-full" />
                </div>
              </div>

              <h3 className="display t-3 mt-5">{t(item.name)}</h3>
              <p className="mt-2 line-clamp-2 min-h-[2.9em] text-[0.98rem] leading-snug text-muted">{t(item.description)}</p>

              <div className="mt-5 flex items-center justify-between gap-3">
                <p className="tnum display text-[1.7rem]">
                  {item.variants?.length ? <span className="mr-1 font-sans text-sm font-medium text-muted">{d.common.from}</span> : null}
                  {money(item.price)}
                </p>
                {item.orderable && item.available ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      cart.add(item.id, item.variants?.[0]?.id);
                      toast(d.home.daily.added);
                    }}
                  >
                    <Icon name="plus" size={18} />
                    {d.common.cta.add}
                  </button>
                ) : (
                  <Link href={`${href("/menu")}#${item.id}`} className="btn btn-sm btn-ghost">
                    {d.common.cta.more}
                  </Link>
                )}
              </div>
            </motion.article>
          );
        })}
        <Link href={href("/menu")} data-theme="saffron" className="group flex w-[60vw] max-w-[17rem] shrink-0 snap-start flex-col justify-between rounded-[2rem] bg-bg p-6 text-fg">
          <Icon name="arrowUpRight" size={44} className="transition-transform duration-500 group-hover:translate-x-1 group-hover:-translate-y-1" />
          <span className="display t-2">{d.home.cats.all}</span>
        </Link>
      </div>
    </section>
  );
}
