"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/icon";

/**
 * Editing surface for long forms. Phone: a full-height sheet that slides up over the page (the
 * tab bar disappears under it, the footer holds the one primary button). Desktop: a panel docked
 * to the right edge, so the list stays visible next to the form.
 */
export function SidePanel({ open, onClose, title, subtitle, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const [wide, setWide] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // the latest onClose without re-running the open effect (it moves focus into the panel)
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && close.current();
    window.addEventListener("keydown", onKey);
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    box.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      html.style.overflow = prev;
    };
  }, [open]);

  if (typeof document === "undefined") return null;
  const off = wide ? { x: "100%", y: 0 } : { x: 0, y: "100%" };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-end sm:items-stretch">
          <motion.button aria-label="Zamknij" tabIndex={-1} className="absolute inset-0 cursor-default bg-ink/55 backdrop-blur-[3px] sm:bg-ink/35 sm:backdrop-blur-none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={onClose} />
          <motion.div
            ref={box}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            data-theme="paper"
            className="relative flex h-[calc(100dvh-max(0.5rem,env(safe-area-inset-top)))] w-full flex-col overflow-hidden rounded-t-[1.75rem] bg-bg text-fg shadow-2xl outline-none sm:h-dvh sm:max-w-[36rem] sm:rounded-none sm:rounded-l-[2rem]"
            initial={off}
            animate={{ x: 0, y: 0 }}
            exit={off}
            transition={{ type: "spring", stiffness: 380, damping: 40, mass: 0.9 }}
          >
            <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3 sm:px-7 sm:py-5">
              <div className="min-w-0 flex-1">
                <h2 className="display truncate text-2xl leading-tight sm:text-3xl">{title}</h2>
                {subtitle && <p className="truncate text-sm text-muted">{subtitle}</p>}
              </div>
              <button type="button" onClick={onClose} aria-label="Zamknij" className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/8 transition hover:bg-fg/15">
                <Icon name="x" size={20} />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-7">{children}</div>
            {footer && <footer className="shrink-0 border-t border-line bg-bg px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-7 sm:pb-5">{footer}</footer>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
