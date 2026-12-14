"use client";
/**
 * The ordering page's basket on a phone: a button at the bottom of the screen (the bag, the count,
 * the sum) that rides along while the menu scrolls. A tap unfolds the order above it — the lines
 * with − / +, the whole bill — and the button itself becomes the one big pay button, worded for
 * the payment chosen ("Zapłać 75 zł" online, "Zamawiam · 75 zł" at the door). Nothing is decided
 * here: the page passes the numbers in and gets `onPay` back.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { CartLines, Totals } from "./basket";
import type { CartView } from "./cart-view";
import type { OrderType, Quote } from "./pricing";

const EASE = [0.22, 1, 0.36, 1] as const;

export function BasketDock({
  shown,
  open,
  onOpen,
  onClose,
  count,
  view,
  quote,
  type,
  located,
  payLabel,
  onPay,
  sending,
  notice,
  stop,
  footnote,
}: {
  /** the button is wanted on screen (something is in the basket and the till is not in view) */
  shown: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  count: number;
  view: CartView;
  quote: Quote;
  type: OrderType;
  located: boolean;
  /** "Zapłać 75 zł" / "Zamawiam · 75 zł" */
  payLabel: string;
  onPay: () => void;
  sending: boolean;
  /** a reason the last try did not go through, shown above the pay button */
  notice?: string | null;
  /** nothing can be ordered right now: this stands in place of the pay button */
  stop?: ReactNode;
  /** the consent line under the bill */
  footnote?: ReactNode;
}) {
  const { d, money } = useI18n();
  const o = d.order;
  const close = useRef<HTMLButtonElement>(null);

  // while the order is unfolded the page under it stays still, Escape folds it back
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    html.classList.add("lenis-stopped");
    const id = requestAnimationFrame(() => close.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKey);
      html.style.overflow = prev;
      html.classList.remove("lenis-stopped");
    };
  }, [open, onClose]);

  return (
    <>
      {/* the folded button */}
      <AnimatePresence>
        {shown && !open && (
          <motion.div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+0.6rem)] z-40 lg:hidden" initial={{ y: 110, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 110, opacity: 0, transition: { duration: 0.2 } }} transition={{ type: "spring", stiffness: 380, damping: 32 }}>
            <button type="button" data-theme="ink" onClick={onOpen} aria-haspopup="dialog" aria-expanded={false} aria-label={`${o.checkout.open} · ${count} · ${money(quote.total)}`} className="flex min-h-16 w-full items-center gap-3 rounded-[var(--r-xl)] bg-bg pl-2.5 pr-5 text-left text-fg shadow-[0_18px_50px_-12px_rgb(0_0_0/0.55)] transition-transform active:scale-[0.985]">
              <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
                <Icon name="bag" size={21} />
                <span className="tnum absolute -right-1.5 -top-1.5 grid h-6 min-w-6 place-items-center overflow-hidden rounded-full bg-on-accent px-1.5 text-sm font-bold text-accent">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span key={count} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }} transition={{ duration: 0.22, ease: EASE }}>
                      {count}
                    </motion.span>
                  </AnimatePresence>
                </span>
              </span>
              <span className="flex-1 text-[1.05rem] font-bold">{o.basket.bar}</span>
              <span className="tnum text-[1.05rem] font-bold">{money(quote.total)}</span>
              <Icon name="chevron" size={18} className="-rotate-90 opacity-70" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* unfolded: the order above, the pay button where the folded button was */}
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[90] lg:hidden" role="dialog" aria-modal="true" aria-label={o.summary.title} data-lenis-prevent>
            <motion.button type="button" tabIndex={-1} aria-label={o.checkout.close} onClick={onClose} className="absolute inset-0 cursor-default bg-ink/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
            <div className="absolute inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+0.6rem)] mx-auto flex max-w-xl flex-col gap-2">
              <motion.div
                data-theme="paper"
                className="flex max-h-[calc(100svh-env(safe-area-inset-bottom,0px)-6.5rem)] origin-bottom flex-col overflow-hidden rounded-[var(--r-xl)] bg-bg text-fg shadow-[0_24px_60px_-20px_rgb(0_0_0/0.6)]"
                initial={{ opacity: 0, y: 40, scaleY: 0.92 }}
                animate={{ opacity: 1, y: 0, scaleY: 1 }}
                exit={{ opacity: 0, y: 30, scaleY: 0.95, transition: { duration: 0.18 } }}
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
              >
                <div className="flex items-center justify-between gap-3 py-2 pl-5 pr-2">
                  <h2 className="display t-4">{o.summary.title}</h2>
                  <button ref={close} type="button" onClick={onClose} aria-label={o.checkout.close} className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/8 transition-colors hover:bg-fg/15">
                    <Icon name="chevron" size={20} className="rotate-90" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
                  <CartLines view={view} />
                  <div className="mt-4">
                    <Totals quote={quote} type={type} located={located} />
                  </div>
                  {footnote && <p className="mt-4 text-center text-sm text-muted">{footnote}</p>}
                </div>
              </motion.div>

              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.2, ease: EASE }}>
                <AnimatePresence initial={false}>
                  {notice && !stop && (
                    <motion.p key={notice} data-theme="paper" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mb-2 flex items-start gap-2.5 rounded-[var(--r-lg)] bg-bg px-4 py-3 font-semibold text-bad" role="alert">
                      <Icon name="alert" size={19} className="mt-0.5 shrink-0" /> {notice}
                    </motion.p>
                  )}
                </AnimatePresence>
                {stop ?? (
                  <button type="button" onClick={onPay} disabled={sending} className="btn btn-lg btn-block !min-h-16 !rounded-[var(--r-xl)] !text-[1.15rem] shadow-[0_18px_50px_-12px_rgb(0_0_0/0.55)]">
                    {sending ? (
                      <>
                        <Dots /> <span className="sr-only">{o.cta.sending}</span>
                      </>
                    ) : (
                      payLabel
                    )}
                  </button>
                )}
              </motion.div>
            </div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
