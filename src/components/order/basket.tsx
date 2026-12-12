"use client";
/** The basket's content: lines with a stepper and an optional note, then the sums. Shown in the phone sheet and in the desktop column. */
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useI18n } from "@/components/i18n";
import { Mascot } from "@/components/site/mascot";
import { Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import type { MenuItem } from "@/lib/types";
import { useCart } from "./cart";
import type { OrderType, Quote } from "./pricing";
import { fill } from "./text";

export function BasketLines({ quote, items }: { quote: Quote; items: Map<string, MenuItem> }) {
  const { d, t, money } = useI18n();
  const b = d.order.basket;
  const cart = useCart();
  const [noteFor, setNoteFor] = useState<string | null>(null);

  if (!quote.lines.length && !quote.gone.length)
    return (
      <div className="grid place-items-center px-2 py-6 text-center">
        <div className="w-28">
          <Mascot mood="idle" />
        </div>
        <p className="display t-4 mt-3">{b.emptyTitle}</p>
        <p className="mt-1 text-muted">{b.emptyText}</p>
      </div>
    );

  return (
    <ul>
      <AnimatePresence initial={false}>
        {quote.lines.map((l) => {
          const item = items.get(l.itemId);
          const variant = item?.variants?.find((v) => v.id === l.variantId);
          const label = variant ? t(variant.label) : item?.size;
          const note = cart.lines.find((x) => x.key === l.key)?.note ?? "";
          const editing = noteFor === l.key || Boolean(note);
          return (
            <motion.li key={l.key} layout="position" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="border-b border-line py-3.5">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">
                    {item ? t(item.name) : l.name}
                    {label && <span className="font-normal text-muted"> · {label}</span>}
                  </p>
                  <p className="tnum mt-0.5 text-sm text-muted">
                    {money(l.unitPrice * l.qty)}
                    {l.packaging > 0 && <span> · {fill(d.order.menu.packaging, { price: money(l.packaging * l.qty) })}</span>}
                  </p>
                </div>
                <Stepper size="sm" value={l.qty} onChange={(v) => cart.setQty(l.key, v)} max={30} />
              </div>
              {editing ? (
                <input className="input mt-2.5 min-h-11 py-2 text-[0.95rem]" value={note} onChange={(e) => cart.setNote(l.key, e.target.value)} placeholder={b.notePh} maxLength={140} aria-label={b.addNote} autoFocus={noteFor === l.key && !note} enterKeyHint="done" />
              ) : (
                <button type="button" onClick={() => setNoteFor(l.key)} className="-ml-1 mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-accent">
                  <Icon name="edit" size={14} /> {b.addNote}
                </button>
              )}
            </motion.li>
          );
        })}
        {quote.gone.map((g) => {
          const item = items.get(g.itemId);
          return (
            <motion.li key={g.key} layout="position" exit={{ opacity: 0, x: -24 }} className="flex items-center gap-3 border-b border-line py-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug line-through opacity-60">{item ? t(item.name) : "—"}</p>
                <p className="text-sm text-bad">{b.gone}</p>
              </div>
              <button type="button" onClick={() => cart.remove(g.key)} className="btn btn-soft btn-sm">
                <Icon name="trash" size={15} /> {b.remove}
              </button>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

export function Totals({ quote, type, located }: { quote: Quote; type: OrderType; located: boolean }) {
  const { d, money } = useI18n();
  const b = d.order.basket;
  const row = "flex items-baseline justify-between gap-4";
  return (
    <div>
      <dl className="flex flex-col gap-1.5 text-[0.98rem]">
        <div className={row}>
          <dt className="text-muted">{b.items}</dt>
          <dd className="tnum font-semibold">{money(quote.subtotal)}</dd>
        </div>
        {quote.packagingFee > 0 && (
          <div className={row}>
            <dt className="text-muted">{b.packaging}</dt>
            <dd className="tnum font-semibold">{money(quote.packagingFee)}</dd>
          </div>
        )}
        <div className={row}>
          <dt className="text-muted">{type === "delivery" ? b.delivery : b.pickup}</dt>
          <dd className="tnum font-semibold">{type === "pickup" ? money(0) : !located || !quote.zone ? <span className="font-normal text-muted">{b.deliveryUnknown}</span> : quote.deliveryFee ? money(quote.deliveryFee) : b.deliveryFree}</dd>
        </div>
        {quote.tip > 0 && (
          <div className={row}>
            <dt className="text-muted">{b.tip}</dt>
            <dd className="tnum font-semibold">{money(quote.tip)}</dd>
          </div>
        )}
        <div className={`${row} mt-2 border-t border-line pt-3`}>
          <dt className="font-bold">{b.total}</dt>
          <dd className="display tnum text-[2.1rem] leading-none">{money(quote.total)}</dd>
        </div>
      </dl>
      {type === "delivery" && quote.zone && quote.lines.length > 0 && quote.missingToMin > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-warn/18 px-3.5 py-2.5 text-sm font-semibold">
          <Icon name="info" size={17} className="mt-0.5 shrink-0" /> {fill(b.minOrder, { amount: money(quote.missingToMin), min: money(quote.zone.minOrder) })}
        </p>
      )}
      {type === "delivery" && quote.lines.length > 0 && quote.missingToMin === 0 && quote.missingToFree > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-ok/14 px-3.5 py-2.5 text-sm font-semibold">
          <Icon name="gift" size={17} className="mt-0.5 shrink-0" /> {fill(b.freeFrom, { amount: money(quote.missingToFree) })}
        </p>
      )}
    </div>
  );
}
