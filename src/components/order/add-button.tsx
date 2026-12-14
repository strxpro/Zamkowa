"use client";
/**
 * Every "add to the basket" button of the site. One behaviour, five looks.
 *
 * A tap is confirmed where the finger is: for about a second the button itself says "Dodano" with
 * a check and shows how many pieces are in the basket now, then it settles into its "in the
 * basket" state (the number stays). There is no toast for a plain add.
 *
 *   price    "ø 30 cm · 32 zł (+)"      menu cards, suggestions: tap a price to add
 *   round    (+)                        a small card with no room for words; "Dodano" pops above it
 *   word     "+ Dodaj"                  the card of the day
 *   cta      "Dodaj za 88 zł"           the dish sheet; `onDone` runs when the confirmation has played
 *   stepper  "(−) 2 (+) ø 30 cm 32 zł"  the ordering list: the pill opens up into − / number / +
 *
 * The button does not know the menu: the page says what a tap adds (`onAdd`, usually useAddToCart()
 * from cart-ui.tsx) and which basket line it stands for (`itemId` + `variantId`, and `halfId` for a
 * half-and-half pizza). The dish sheet adds several sizes of a dish with one tap: its button counts
 * the whole dish (`whole`) and is `disabled` while nothing is chosen.
 *
 * A dish that asks before it is added (a pizza: size and toppings; a sauce: which one) is `asks`:
 * its tap only runs `onAdd` (which opens the options sheet, options.tsx) and says no "Dodano"; the
 * sheet's own button does. Its number counts every line of that size, whatever was picked on it,
 * and its − takes one piece off the line added last.
 */
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/fill";
import "./add-button.css";
import { useCart } from "./cart";
import { lineKey } from "./pricing";

/** how long a button says "Dodano" */
export const ADD_HOLD = 1100;
/** the dish sheet closes sooner: the dish flies back to its place, which is a confirmation too */
const CTA_HOLD = 750;

type Base = {
  itemId: string;
  variantId?: string;
  /** a half-and-half pizza: the pizza on the other half */
  halfId?: string;
  /** "Margharita ø 30 cm": for screen readers */
  name: string;
  onAdd: () => void;
  /** a tap opens the options sheet instead of adding (useOptions().asks(item)) */
  asks?: boolean;
  className?: string;
};
type Props = Base &
  (
    | { look: "price"; /** formatted */ price: string; label?: string; full?: boolean }
    | { look: "round" }
    | { look: "word" }
    | { look: "cta"; text: string; onDone?: () => void; /** nothing to add yet */ disabled?: boolean; /** count every size of the dish, not one line */ whole?: boolean; /** the longest wording this button will show: it keeps that width, so a growing price never moves what stands beside it */ widest?: string }
    | { look: "stepper"; price: string; label?: string }
  );

/** The shared behaviour: pieces of this line in the basket, and "just added" for a moment after a tap. */
function useAdded(p: Base, hold: number, onDone?: () => void, whole = false) {
  const cart = useCart();
  const key = lineKey(p.itemId, p.variantId, p.halfId);
  const n = whole ? cart.qtyOf(p.itemId) : p.asks ? cart.qtyOfSize(p.itemId, p.variantId) : (cart.lines.find((l) => l.key === key)?.qty ?? 0);
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const after = useRef(onDone);
  after.current = onDone;
  useEffect(() => () => clearTimeout(timer.current), []);
  const tap = () => {
    p.onAdd();
    // the options sheet takes over: its own button confirms
    if (p.asks) return;
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setDone(false);
      after.current?.();
    }, hold);
  };
  return { cart, key, n, done, tap };
}

/** The button's own words and "✓ Dodano" in the same place: one fades up and out, the other comes in from below. */
function Swap({ done, check = true, className = "", sizer, children }: { done: boolean; /** draw the check before the word */ check?: boolean; className?: string; /** invisible words that only hold the width */ sizer?: string; children: ReactNode }) {
  const { d } = useI18n();
  return (
    <span className={`add-swap ${className}`}>
      <span data-off={done ? "up" : undefined} className="flex items-center gap-1.5">
        {children}
      </span>
      <span aria-hidden data-off={done ? undefined : "down"} className="flex items-center gap-1.5 whitespace-nowrap">
        {check && <Icon name="check" size={17} strokeWidth={2.6} className="shrink-0" />}
        {d.order.menu.done}
      </span>
      {sizer && (
        <span aria-hidden className="tnum invisible whitespace-nowrap">
          {sizer}
        </span>
      )}
    </span>
  );
}

/** Screen readers hear what a sighted guest sees on the button. */
function Heard({ done, name }: { done: boolean; name: string }) {
  const { d } = useI18n();
  return (
    <span className="sr-only" aria-live="polite">
      {done ? fill(d.order.menu.added, { name }) : ""}
    </span>
  );
}

export function AddButton(p: Props) {
  const { d } = useI18n();
  const { cart, key, n, done, tap } = useAdded(p, p.look === "cta" ? CTA_HOLD : ADD_HOLD, p.look === "cta" ? p.onDone : undefined, p.look === "cta" && p.whole);
  const aria = `${d.common.cta.add}: ${p.name}`;
  const cls = p.className ?? "";

  if (p.look === "price") {
    const on = n > 0 || done;
    // a bare price is a short pill: it has no room for "Dodano", so the confirmation grows out of it to the left
    const grows = !p.label && !p.full;
    const count = (
      <span key={n} className="add-pop tnum text-[0.95rem] font-bold">
        {n}
      </span>
    );
    return (
      <button type="button" onClick={tap} disabled={n >= 30} aria-label={`${aria}, ${p.price}`} className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full pl-3 pr-1.5 text-[0.95rem] font-semibold transition-[background-color,color,transform] duration-200 active:scale-95 disabled:opacity-60 ${p.full ? "w-full justify-between" : ""} ${on ? "bg-accent text-on-accent" : "bg-fg/7 hover:bg-fg/12"} ${cls}`}>
        {grows ? (
          <span className="tnum whitespace-nowrap">{p.price}</span>
        ) : (
          <Swap done={done}>
            {/* a narrow pill ("ø 40 cm" + "PLN 48" in half a phone) puts the price under the size instead of cutting either */}
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-left leading-[1.15]">
              {p.label && <span className="whitespace-nowrap text-[0.9rem] font-medium opacity-75">{p.label}</span>}
              <span className="tnum whitespace-nowrap">{p.price}</span>
            </span>
          </Swap>
        )}
        {/* the circle is as far from the pill's edge on every side: the two curves run parallel */}
        <span className={`grid size-[1.95rem] shrink-0 place-items-center rounded-full transition-colors duration-200 ${done ? "bg-on-accent text-accent" : n ? "bg-on-accent/20" : "bg-accent text-on-accent"}`}>{n ? count : <Icon name="plus" size={16} />}</span>
        {grows && (
          <span aria-hidden data-on={done || undefined} className="add-grow">
            <Icon name="check" size={17} strokeWidth={2.6} className="shrink-0" />
            {d.order.menu.done}
            <span className="grid size-[1.95rem] shrink-0 place-items-center rounded-full bg-on-accent text-accent">{n > 0 && count}</span>
          </span>
        )}
        <Heard done={done} name={p.name} />
      </button>
    );
  }

  if (p.look === "round")
    return (
      <button type="button" onClick={tap} disabled={n >= 30} aria-label={aria} className={`relative grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-transform active:scale-90 ${cls}`}>
        <span key={done ? "done" : "add"} className={done ? "add-pop" : ""}>
          <Icon name={done ? "check" : "plus"} size={18} strokeWidth={done ? 2.6 : 2} />
        </span>
        {n > 0 && (
          <span key={n} className="add-pop tnum absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-fg px-1 text-[0.72rem] font-bold text-bg">
            {n}
          </span>
        )}
        {done && (
          <span aria-hidden className="add-bubble" style={{ "--add-hold": `${ADD_HOLD}ms` } as CSSProperties}>
            <Icon name="check" size={15} strokeWidth={2.6} />
            {d.order.menu.done}
          </span>
        )}
        <Heard done={done} name={p.name} />
      </button>
    );

  if (p.look === "word" || p.look === "cta") {
    const big = p.look === "cta";
    return (
      <button type="button" onClick={() => !(big && done) && tap()} disabled={big && p.disabled && !done} aria-label={big ? undefined : aria} className={`btn ${big ? "btn-lg flex-1" : "btn-sm"} ${cls}`}>
        <Swap done={done} sizer={big ? p.widest : undefined}>
          {big ? (
            <span className="tnum">{p.text}</span>
          ) : (
            <>
              <Icon name="plus" size={18} className="shrink-0" />
              {d.common.cta.add}
            </>
          )}
        </Swap>
        {n > 0 && (!big || done) && (
          <span key={n} className={`add-pop tnum -mr-1 grid place-items-center rounded-full bg-on-accent font-bold text-accent ${big ? "h-7 min-w-7 px-1.5 text-[0.95rem]" : "h-5 min-w-5 px-1 text-[0.72rem]"}`}>
            {n}
          </span>
        )}
        <Heard done={done} name={p.name} />
      </button>
    );
  }

  /* stepper: one pill, two states. It stretches when the first piece lands in the basket, so adding
     feels like the button opening up, not like one control replacing another. */
  const pop = { type: "spring", stiffness: 520, damping: 30 } as const;
  return (
    <MotionConfig reducedMotion="user">
      <motion.div layout transition={pop} className={`inline-flex min-h-12 items-center overflow-hidden rounded-full transition-colors duration-300 ${n ? "bg-accent text-on-accent" : "bg-fg/7"} ${cls}`} style={{ borderRadius: 999 }}>
        <AnimatePresence initial={false} mode="popLayout">
          {n > 0 && (
            <motion.button key="minus" layout type="button" aria-label={`${n > 1 ? d.order.basket.less : d.order.basket.remove}: ${p.name}`} onClick={() => (p.asks ? cart.dropOne(p.itemId, p.variantId) : cart.setQty(key, n - 1))} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.4 }} transition={pop} className="ml-1 grid size-10 shrink-0 place-items-center rounded-full bg-on-accent/15 active:scale-90">
              <Icon name="minus" size={17} />
            </motion.button>
          )}
          {n > 0 && (
            <motion.span key="n" layout initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.4 }} transition={pop} className="tnum grid min-w-8 place-items-center px-1 text-[1.05rem] font-bold">
              <span key={n} className="add-pop">
                {n}
              </span>
            </motion.span>
          )}
        </AnimatePresence>
        <motion.button layout type="button" onClick={tap} disabled={n >= 30} aria-label={`${aria}, ${p.price}`} transition={pop} className={`inline-flex min-h-12 items-center gap-2 pr-1 text-[1rem] font-semibold active:scale-[0.97] ${n ? "pl-1" : "pl-4"}`}>
          <span className={`grid size-10 shrink-0 place-items-center rounded-full ${n ? "order-first bg-on-accent text-accent" : "order-last bg-accent text-on-accent"}`}>
            <span key={done ? "done" : "add"} className={done ? "add-pop" : ""}>
              <Icon name={done ? "check" : "plus"} size={17} strokeWidth={done ? 2.6 : 2} />
            </span>
          </span>
          <Swap done={done} check={false} className={n ? "pr-3" : ""}>
            {p.label && <span className={`whitespace-nowrap font-medium ${n ? "opacity-85" : "opacity-70"}`}>{p.label}</span>}
            <span className="tnum whitespace-nowrap">{p.price}</span>
          </Swap>
        </motion.button>
        <Heard done={done} name={p.name} />
      </motion.div>
    </MotionConfig>
  );
}
