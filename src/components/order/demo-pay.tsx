"use client";
/**
 * Demo mode of "pay online" (no STRIPE_SECRET_KEY on the server): a card form that is loudly a
 * simulation. Nothing typed here leaves the browser — the order is sent as "online" and the
 * server itself marks it paid with provider "demo".
 */
import { useState } from "react";
import { useI18n } from "@/components/i18n";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { fill } from "./text";

export function DemoPaySheet({ open, onClose, amount, busy, onPay }: { open: boolean; onClose: () => void; amount: string; busy: boolean; onPay: () => void }) {
  const { d } = useI18n();
  const p = d.order.pay;
  const [card, setCard] = useState("4242 4242 4242 4242");
  const [exp, setExp] = useState("12/30");
  const [cvc, setCvc] = useState("123");
  const groups = (v: string) => v.replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 ");

  return (
    <Sheet open={open} onClose={busy ? () => {} : onClose} title={p.demoTitle} size="sm">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onPay();
        }}
      >
        <p data-theme="saffron" className="flex items-center gap-2.5 rounded-2xl bg-bg px-4 py-3 font-bold text-fg">
          <Icon name="alert" size={20} className="shrink-0" /> {p.demoBanner}
        </p>
        <p className="text-[0.95rem] text-muted">{p.demoText}</p>

        <div data-theme="plum" className="rounded-[var(--r-md)] bg-bg p-4 text-fg">
          <div className="flex items-center justify-between">
            <Icon name="card" size={28} />
            <span className="eyebrow opacity-80">demo</span>
          </div>
          <label className="mt-5 block">
            <span className="text-xs font-semibold uppercase tracking-wider opacity-70">{p.cardNumber}</span>
            <input value={card} onChange={(e) => setCard(groups(e.target.value))} inputMode="numeric" autoComplete="off" className="tnum mt-1 block w-full bg-transparent text-[1.35rem] font-semibold tracking-wide outline-none" aria-label={p.cardNumber} />
          </label>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider opacity-70">{p.cardExp}</span>
              <input value={exp} onChange={(e) => setExp(e.target.value.replace(/[^\d/]/g, "").slice(0, 5))} inputMode="numeric" autoComplete="off" className="tnum mt-1 block w-full bg-transparent text-lg font-semibold outline-none" aria-label={p.cardExp} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider opacity-70">{p.cardCvc}</span>
              <input value={cvc} onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" autoComplete="off" className="tnum mt-1 block w-full bg-transparent text-lg font-semibold outline-none" aria-label={p.cardCvc} />
            </label>
          </div>
        </div>

        <button className="btn btn-lg btn-block" disabled={busy}>
          {busy ? <Dots /> : fill(p.demoPay, { amount })}
        </button>
        {busy && (
          <p className="text-center text-sm text-muted" role="status">
            {p.processing}
          </p>
        )}
      </form>
    </Sheet>
  );
}
