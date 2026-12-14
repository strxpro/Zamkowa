"use client";
/**
 * What a basket is made of, wherever it is shown (the sheet of every page, the column of the
 * ordering page): a line with its picture, name, size, price, − / + and an optional note; the
 * sums. Lines are drawn from a CartView (cart-view.ts), never from the saved basket itself.
 */
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useI18n } from "@/components/i18n";
import { DishThumb } from "@/components/site/dish-art";
import { Icon } from "@/components/ui/icon";
import { useCart } from "./cart";
import type { CartView, CartViewGone, CartViewLine, Thumb } from "./cart-view";
import { HalfPizza } from "./half-pizza";
import type { OrderType, Quote } from "./pricing";
import { fill } from "./text";

/** The small picture of a dish: its 3D render (or drawing); a half-and-half pizza is drawn from its two halves; a thing with no picture gets a quiet plate. */
export function LineThumb({ thumb, half, size = 56, className = "" }: { thumb: Thumb; /** the other pizza of a half-and-half */ half?: Thumb; size?: number; className?: string }) {
  if (half)
    return (
      <span className={`block shrink-0 ${className}`} style={{ width: size, height: size }}>
        <HalfPizza left={thumb} right={half} sizes={`${size}px`} />
      </span>
    );
  if (thumb.image || thumb.art) return <DishThumb item={thumb} view="render" size={size} sizes={`${size}px`} className={`shrink-0 ${className}`} />;
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-fg/7 text-muted ${className}`} style={{ width: size, height: size }}>
      <Icon name="utensils" size={Math.round(size * 0.42)} strokeWidth={1.6} />
    </span>
  );
}

const ROW = "grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 border-b border-line py-3.5";

export function CartLines({ view, pending = [] }: { view: CartView; /** keys of lines that have no price yet */ pending?: string[] }) {
  return (
    <ul aria-busy={pending.length > 0 || undefined}>
      <AnimatePresence initial={false}>
        {view.lines.map((l) => (
          <Line key={l.key} line={l} />
        ))}
        {view.gone.map((g) => (
          <Gone key={g.key} gone={g} />
        ))}
      </AnimatePresence>
      {/* the first answer is on its way: the lines keep their places */}
      {pending.map((key) => (
        <li key={key} aria-hidden className={ROW}>
          <span className="skeleton row-span-2 size-14 !rounded-full" />
          <span className="flex items-center justify-between gap-3">
            <span className="skeleton h-5 w-3/5" />
            <span className="skeleton h-5 w-12" />
          </span>
          <span className="mt-1.5 flex items-center justify-between gap-2">
            <span className="skeleton h-4 w-16" />
            <span className="skeleton h-[3.25rem] w-[7.75rem] !rounded-full" />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Line({ line }: { line: CartViewLine }) {
  const { d, money } = useI18n();
  const b = d.order.basket;
  const cart = useCart();
  const [writing, setWriting] = useState(false);
  const note = cart.lines.find((x) => x.key === line.key)?.note ?? "";
  const noted = writing || Boolean(note);
  const full = [line.name, line.label, line.detail].filter(Boolean).join(" ");
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className={ROW}>
      <LineThumb thumb={line.thumb} half={line.half} className="row-span-2" />
      <div className="flex items-baseline justify-between gap-3">
        {/* the size stands beside the name while it fits, and moves under it whole when it does not */}
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 font-semibold leading-snug">
          <span className="min-w-0 [overflow-wrap:anywhere]">{line.name}</span>
          {line.label && <span className="font-normal text-muted">{line.label}</span>}
          {/* what was picked on it: the sauce, the toppings */}
          {line.detail && <span className="basis-full font-normal leading-snug text-muted [overflow-wrap:anywhere]">{line.detail}</span>}
        </p>
        <p className="tnum shrink-0 font-semibold">{money(line.unitPrice * line.qty)}</p>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        {noted ? (
          <span />
        ) : (
          <button type="button" onClick={() => setWriting(true)} aria-label={`${b.addNote}: ${full}`} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 font-medium text-muted">
            <Icon name="edit" size={16} /> {b.note}
          </button>
        )}
        <Qty value={line.qty} onChange={(v) => cart.setQty(line.key, v)} name={full} />
      </div>
      {noted && <input className="input col-span-2 mt-2.5 min-h-11 py-2" value={note} onChange={(e) => cart.setNote(line.key, e.target.value)} placeholder={b.notePh} maxLength={140} aria-label={`${b.addNote}: ${full}`} autoFocus={writing && !note} enterKeyHint="done" />}
    </motion.li>
  );
}

function Gone({ gone }: { gone: CartViewGone }) {
  const { d } = useI18n();
  const b = d.order.basket;
  const cart = useCart();
  return (
    <motion.li layout="position" exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="flex items-center gap-3 border-b border-line py-3.5">
      <div className="min-w-0 flex-1">
        {/* a dish that was deleted from the menu has no name any more */}
        {gone.name && <p className="font-semibold leading-snug line-through opacity-60">{gone.name}</p>}
        <p className="text-bad">{b.gone}</p>
      </div>
      <button type="button" onClick={() => cart.remove(gone.key)} aria-label={gone.name ? `${b.remove}: ${gone.name}` : undefined} className="btn btn-soft btn-sm !min-h-11">
        {b.remove}
      </button>
    </motion.li>
  );
}

/** − 2 + for a basket line. The last piece leaves with a bin, not a minus: one tap removes the line. */
function Qty({ value, onChange, name }: { value: number; onChange: (v: number) => void; name: string }) {
  const { d } = useI18n();
  const b = d.order.basket;
  const last = value <= 1;
  return (
    <div className="inline-flex shrink-0 items-center rounded-full bg-fg/8 p-1">
      <button type="button" aria-label={`${last ? b.remove : b.less}: ${name}`} onClick={() => onChange(value - 1)} className="grid size-11 place-items-center rounded-full bg-card transition-transform active:scale-90">
        <Icon name={last ? "trash" : "minus"} size={18} />
      </button>
      <span className="tnum relative grid h-8 w-8 place-items-center overflow-hidden font-semibold max-[359px]:w-6" aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={value} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
            {value}
          </motion.span>
        </AnimatePresence>
      </span>
      <button type="button" aria-label={`${b.more}: ${name}`} disabled={value >= 30} onClick={() => onChange(value + 1)} className="grid size-11 place-items-center rounded-full bg-accent text-on-accent transition-transform active:scale-90 disabled:opacity-40">
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
}

const SUM_ROW = "flex items-baseline justify-between gap-4";

/** The short sums of a basket that is not an order yet: the dishes and their packaging. Delivery is counted at the till. */
export function Sums({ view, busy = false }: { view: CartView; /** some lines have no price yet */ busy?: boolean }) {
  const { d, money } = useI18n();
  const b = d.order.basket;
  return (
    <dl className="flex flex-col gap-1.5">
      <div className={SUM_ROW}>
        <dt className="text-muted">{b.items}</dt>
        <dd className="tnum font-semibold">{busy ? <span className="skeleton block h-5 w-14" /> : money(view.subtotal)}</dd>
      </div>
      {view.packagingFee > 0 && !busy && (
        <div className={SUM_ROW}>
          <dt className="text-muted">{b.packaging}</dt>
          <dd className="tnum font-semibold">{money(view.packagingFee)}</dd>
        </div>
      )}
    </dl>
  );
}

/** The whole bill of an order (the ordering page): dishes, packaging, delivery, tip, total. */
export function Totals({ quote, type, located }: { quote: Quote; type: OrderType; located: boolean }) {
  const { d, money } = useI18n();
  const b = d.order.basket;
  return (
    <div>
      <dl className="flex flex-col gap-1.5">
        <div className={SUM_ROW}>
          <dt className="text-muted">{b.items}</dt>
          <dd className="tnum font-semibold">{money(quote.subtotal)}</dd>
        </div>
        {quote.packagingFee > 0 && (
          <div className={SUM_ROW}>
            <dt className="text-muted">{b.packaging}</dt>
            <dd className="tnum font-semibold">{money(quote.packagingFee)}</dd>
          </div>
        )}
        <div className={SUM_ROW}>
          <dt className="text-muted">{type === "delivery" ? b.delivery : b.pickup}</dt>
          <dd className="tnum font-semibold">{type === "pickup" ? money(0) : !located || !quote.zone ? <span className="font-normal text-muted">{b.deliveryUnknown}</span> : quote.deliveryFee ? money(quote.deliveryFee) : b.deliveryFree}</dd>
        </div>
        {quote.tip > 0 && (
          <div className={SUM_ROW}>
            <dt className="text-muted">{b.tip}</dt>
            <dd className="tnum font-semibold">{money(quote.tip)}</dd>
          </div>
        )}
        <div className={`${SUM_ROW} mt-2 border-t border-line pt-3`}>
          <dt className="font-bold">{b.total}</dt>
          <dd className="display tnum text-[2.1rem] leading-none">{money(quote.total)}</dd>
        </div>
      </dl>
      {type === "delivery" && quote.zone && quote.lines.length > 0 && quote.missingToMin > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-warn/18 px-3.5 py-2.5 font-semibold">
          <Icon name="info" size={18} className="mt-0.5 shrink-0" /> {fill(b.minOrder, { amount: money(quote.missingToMin), min: money(quote.zone.minOrder) })}
        </p>
      )}
      {type === "delivery" && quote.lines.length > 0 && quote.missingToMin === 0 && quote.missingToFree > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-ok/14 px-3.5 py-2.5 font-semibold">
          <Icon name="gift" size={18} className="mt-0.5 shrink-0" /> {fill(b.freeFrom, { amount: money(quote.missingToFree) })}
        </p>
      )}
    </div>
  );
}
