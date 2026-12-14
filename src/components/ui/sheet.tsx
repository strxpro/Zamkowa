"use client";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icon";

/**
 * Bottom sheet on phones (drag the handle down to close), centred dialog on larger screens.
 * `theme` re-themes the sheet's content (any data-theme from globals.css).
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  theme = "paper",
  size = "md",
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  theme?: string;
  size?: "sm" | "md" | "lg";
  footer?: ReactNode;
}) {
  const drag = useDragControls();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    html.classList.add("lenis-stopped");
    return () => {
      window.removeEventListener("keydown", onKey);
      html.style.overflow = prev;
      html.classList.remove("lenis-stopped");
    };
  }, [open, onClose]);

  if (typeof document === "undefined") return null;
  const width = size === "sm" ? "sm:max-w-md" : size === "lg" ? "sm:max-w-3xl" : "sm:max-w-xl";

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-6" data-lenis-prevent>
          <motion.button aria-label="Zamknij" className="absolute inset-0 cursor-default bg-ink/65" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            data-theme={theme}
            className={`relative flex max-h-[92dvh] w-full ${width} flex-col nest overflow-hidden rounded-t-[var(--r-out)] bg-bg text-fg shadow-2xl [--inset:1.25rem] [--r-out:var(--r-xl)] sm:rounded-[var(--r-out)] sm:[--inset:1.75rem]`}
            initial={{ y: "100%", opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0.6 }}
            transition={{ type: "spring", stiffness: 380, damping: 38, mass: 0.9 }}
            drag="y"
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => (info.offset.y > 120 || info.velocity.y > 600) && onClose()}
          >
            <div className="flex shrink-0 touch-none items-center justify-between gap-4 px-5 pb-2 pt-3 sm:px-7 sm:pt-6" onPointerDown={(e) => drag.start(e)}>
              <span className="absolute left-1/2 top-2 h-1.5 w-11 -translate-x-1/2 rounded-full bg-fg/20 sm:hidden" />
              <div className="display t-4 min-w-0 pt-3 sm:pt-0">{title}</div>
              <button onClick={onClose} aria-label="Zamknij" className="mt-2 grid size-11 shrink-0 place-items-center rounded-full bg-fg/8 transition hover:bg-fg/15 sm:mt-0">
                <Icon name="x" size={20} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-7">{children}</div>
            {footer && <div className="shrink-0 border-t border-line bg-bg px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-7">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
