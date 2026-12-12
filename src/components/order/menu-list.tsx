"use client";
/**
 * The menu as an ordering list: sticky category chips, compact rows, sizes as buttons. A size
 * button and its quantity stepper are one pill that stretches when the first piece lands in the
 * basket, so adding feels like the button opening up, not like one control replacing another.
 */
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { DishThumb } from "@/components/site/dish-art";
import { Icon } from "@/components/ui/icon";
import type { MenuItem, MenuVariant } from "@/lib/types";
import { useCart } from "./cart";

export type MenuGroup = { id: string; name: string; items: MenuItem[] };

const anchor = (id: string) => `kat-${id}`;

export function MenuList({ groups, locked }: { groups: MenuGroup[]; /** nothing can be ordered right now (paused) */ locked?: boolean }) {
  const { d } = useI18n();
  const [active, setActive] = useState(groups[0]?.id ?? "");
  const rail = useRef<HTMLDivElement>(null);
  const jumping = useRef(0);

  // the category on screen lights up its chip…
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        if (Date.now() < jumping.current) return;
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id.slice(4));
      },
      { rootMargin: "-22% 0px -68% 0px" },
    );
    for (const g of groups) {
      const el = document.getElementById(anchor(g.id));
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [groups]);
  // …and the chip keeps itself in view
  useEffect(() => {
    const box = rail.current;
    const chip = box?.querySelector<HTMLElement>(`[data-chip="${active}"]`);
    if (box && chip) box.scrollTo({ left: chip.offsetLeft - (box.clientWidth - chip.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  const jump = (id: string) => {
    setActive(id);
    jumping.current = Date.now() + 900;
    document.getElementById(anchor(id))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div>
      <nav aria-label={d.order.menu.title} className="sticky top-[var(--header-h)] z-30 -mx-[var(--pad)] bg-bg/90 shadow-[0_1px_0_var(--line)] backdrop-blur-xl lg:mx-0 lg:rounded-b-[var(--r-md)]">
        <div ref={rail} className="no-scrollbar flex gap-1.5 overflow-x-auto px-[var(--pad)] py-2.5 lg:px-3">
          {groups.map((g) => {
            const on = g.id === active;
            return (
              <button key={g.id} type="button" data-chip={g.id} onClick={() => jump(g.id)} aria-current={on ? "true" : undefined} className={`relative min-h-11 shrink-0 rounded-full px-4 font-semibold transition-colors ${on ? "text-on-accent" : "text-fg/75 hover:text-fg"}`}>
                {on && <motion.span layoutId="order-cat" className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative whitespace-nowrap">{g.name}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {groups.map((g) => (
        <section key={g.id} id={anchor(g.id)} className="scroll-mt-[calc(var(--header-h)+4.25rem)] pt-9 first:pt-7" aria-labelledby={`${anchor(g.id)}-h`}>
          <h3 id={`${anchor(g.id)}-h`} className="display t-3">
            {g.name}
          </h3>
          <ul className="mt-2">
            {g.items.map((item) => (
              <Row key={item.id} item={item} locked={locked} />
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-8 text-sm text-muted">{d.order.menu.onlyHere}</p>
    </div>
  );
}

function Row({ item, locked }: { item: MenuItem; locked?: boolean }) {
  const { d, t } = useI18n();
  const off = !item.available;
  const desc = t(item.description);
  const variants: (MenuVariant | undefined)[] = item.variants?.length ? item.variants : [undefined];
  return (
    <li className={`grid grid-cols-[3.5rem_1fr] gap-x-3.5 border-b border-line py-4 last:border-0 ${off ? "opacity-55" : ""}`}>
      <div className={`size-14 ${off ? "grayscale" : ""}`}>
        <DishThumb item={item} size={56} className="h-full w-full" />
      </div>
      <div className="min-w-0">
        <p className="text-[1.08rem] font-semibold leading-snug">{t(item.name)}</p>
        {desc && <p className="mt-0.5 line-clamp-2 text-[0.95rem] leading-snug text-muted">{desc}</p>}
      </div>
      <div className="col-span-2 mt-3 flex flex-wrap items-center gap-2 sm:col-span-1 sm:col-start-2">
        {off ? (
          <span className="chip">{d.common.unavailable}</span>
        ) : (
          <LayoutGroup id={item.id}>
            {variants.map((v) => (
              <AddPill key={v?.id ?? "one"} item={item} variant={v} locked={locked} />
            ))}
          </LayoutGroup>
        )}
      </div>
    </li>
  );
}

const pop = { type: "spring", stiffness: 520, damping: 30 } as const;

/** "ø 30 cm · 32 zł (+)" → "(−) 2 (+) ø 30 cm · 32 zł": one pill, two states. */
function AddPill({ item, variant, locked }: { item: MenuItem; variant?: MenuVariant; locked?: boolean }) {
  const { d, t, money } = useI18n();
  const cart = useCart();
  const key = variant ? `${item.id}:${variant.id}` : item.id;
  const n = cart.lines.find((l) => l.key === key)?.qty ?? 0;
  const label = variant ? t(variant.label) : item.size;
  const price = variant?.price ?? item.price;
  const name = `${t(item.name)}${label ? ` ${label}` : ""}`;

  if (locked)
    return (
      <span className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-[0.95rem] font-semibold">
        {label && <span className="font-medium text-muted">{label}</span>}
        <span className="tnum">{money(price)}</span>
      </span>
    );

  return (
    <motion.div layout transition={pop} className={`inline-flex min-h-12 items-center overflow-hidden rounded-full transition-colors duration-300 ${n ? "bg-accent text-on-accent" : "bg-fg/7"}`} style={{ borderRadius: 999 }}>
      <AnimatePresence initial={false} mode="popLayout">
        {n > 0 && (
          <motion.button key="minus" layout type="button" aria-label={`${d.order.basket.remove}: ${name}`} onClick={() => cart.setQty(key, n - 1)} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.4 }} transition={pop} className="ml-1 grid size-10 shrink-0 place-items-center rounded-full bg-on-accent/15 active:scale-90">
            <Icon name="minus" size={17} />
          </motion.button>
        )}
        {n > 0 && (
          <motion.span key="n" layout initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.4 }} transition={pop} className="tnum grid min-w-8 place-items-center px-1 text-[1.05rem] font-bold" aria-live="polite">
            {n}
          </motion.span>
        )}
      </AnimatePresence>
      <motion.button layout type="button" onClick={() => cart.add(item.id, variant?.id)} disabled={n >= 30} aria-label={`${d.common.cta.add}: ${name}, ${money(price)}`} transition={pop} className={`inline-flex min-h-12 items-center gap-2 pr-1 text-[0.95rem] font-semibold active:scale-[0.97] ${n ? "pl-1" : "pl-4"}`}>
        <span className={`grid size-10 shrink-0 place-items-center rounded-full ${n ? "order-first bg-on-accent text-accent" : "order-last bg-accent text-on-accent"}`}>
          <Icon name="plus" size={17} />
        </span>
        {label && <span className={`whitespace-nowrap font-medium ${n ? "opacity-85" : "opacity-70"}`}>{label}</span>}
        <span className={`tnum whitespace-nowrap ${n ? "pr-3" : ""}`}>{money(price)}</span>
      </motion.button>
    </motion.div>
  );
}
