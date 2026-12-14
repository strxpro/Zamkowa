"use client";
/**
 * "Może coś jeszcze?" — a few things that go with the basket, each added with one tap. The list
 * itself comes from the rule in suggest.ts (via the CartView); this only shows it.
 *
 * A suggestion that was just tapped stays for the moment its button says "Dodano", then leaves:
 * it is a basket line now. `compact` lays the same things out as small cards in one row (two rows
 * on a phone): the ordering page shows them like that right before the bill.
 */
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { ADD_HOLD, AddButton } from "./add-button";
import { LineThumb } from "./basket";
import type { CartItem } from "./cart-view";
import { useCartActions } from "./cart-ui";
import { useOptions } from "./options-ctx";

export function Suggestions({ items, compact = false, title = true, className = "" }: { items: CartItem[]; compact?: boolean; /** print the question above the list */ title?: boolean; className?: string }) {
  const { d, money } = useI18n();
  const { add } = useCartActions();
  const options = useOptions();
  const id = useId();
  /** just added: still on the list although the basket has them */
  const [kept, setKept] = useState<CartItem[]>([]);
  const order = useRef<string[]>([]);
  /** how many the list held before the first of the kept ones was tapped */
  const slots = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // The tapped row must stay under the finger while its button says "Dodano", but its new basket
  // line appears above it and would push it down: the list it scrolls in is moved by as much.
  const held = useRef<{ el: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const h = held.current;
    if (!h || !h.el.isConnected) return;
    const moved = h.el.getBoundingClientRect().top - h.top;
    if (Math.abs(moved) < 1) return;
    scroller(h.el)?.scrollBy(0, moved);
    held.current = null;
  });

  // A kept one stays where it was; new ones join at the end. While one is kept the list does not
  // grow: the thing that takes its place waits until it has left, so nothing below is pushed down.
  const all = [...items, ...kept.filter((k) => !items.some((i) => i.key === k.key))];
  for (const s of all) if (!order.current.includes(s.key)) order.current.push(s.key);
  if (!kept.length) slots.current = items.length;
  const shown = [...all].sort((a, b) => order.current.indexOf(a.key) - order.current.indexOf(b.key)).slice(0, Math.max(slots.current, items.length));
  if (!shown.length) return null;

  const tap = (s: CartItem, row: HTMLElement | null) => {
    if (row) held.current = { el: row, top: row.getBoundingClientRect().top };
    setKept((k) => (k.some((x) => x.key === s.key) ? k : [...k, s]));
    add(s);
    timers.current.push(
      setTimeout(() => {
        held.current = null;
        setKept((k) => k.filter((x) => x.key !== s.key));
      }, ADD_HOLD),
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <section className={className} aria-label={d.order.suggest.title}>
        {title && <h3 className="display t-4">{d.order.suggest.title}</h3>}
        <ul className={compact ? "grid grid-cols-2 gap-2 sm:grid-cols-4" : `flex flex-col ${title ? "mt-1.5" : ""}`}>
          <AnimatePresence initial={false}>
            {shown.map((s) => {
              const full = s.label ? `${s.name} ${s.label}` : s.name;
              // a sauce asks which one first: the options sheet adds it, the row stays until then
              const dish = options.items.find((i) => i.id === s.itemId);
              const asks = !!dish && options.asks(dish);
              const button = <AddButton look="price" asks={asks} full={compact} itemId={s.itemId} variantId={s.variantId} name={full} price={money(s.unitPrice)} onAdd={() => (dish && asks ? options.open({ item: dish, variantId: s.variantId }) : tap(s, document.getElementById(`${id}-${s.key}`)))} />;
              return compact ? (
                // the card's corner runs parallel to the round things inside it: 22 px of theirs + 8 px of padding
                <motion.li key={s.key} id={`${id}-${s.key}`} layout="position" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ duration: 0.22 }} className="flex min-w-0 flex-col justify-between gap-2 nest rounded-[var(--r-out)] bg-card p-2 [--inset:0.5rem] [--r-out:var(--r-xl)] shadow-[inset_0_0_0_1px_var(--line)]">
                  <div className="flex items-center gap-2">
                    {/* half of the narrowest phone has no room for a picture beside a word like "czosnkowe" */}
                    <LineThumb thumb={s.thumb} size={44} className="max-[359px]:!hidden" />
                    <p className="min-w-0 pr-1 font-semibold leading-[1.15] [overflow-wrap:anywhere] max-[359px]:pl-1.5 max-[359px]:pt-1">
                      {s.name}
                      {s.label && <span className="block font-normal text-muted">{s.label}</span>}
                    </p>
                  </div>
                  {button}
                </motion.li>
              ) : (
                <motion.li key={s.key} id={`${id}-${s.key}`} layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.22 }} className="flex items-center gap-3 py-2">
                  <LineThumb thumb={s.thumb} size={48} />
                  <p className="min-w-0 flex-1 font-semibold leading-snug [overflow-wrap:anywhere]">
                    {s.name}
                    {s.label && <span className="block font-normal text-muted">{s.label}</span>}
                  </p>
                  {button}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      </section>
    </MotionConfig>
  );
}

/** The nearest thing this element scrolls in (the sheet's body, the basket column); null = the page itself. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
