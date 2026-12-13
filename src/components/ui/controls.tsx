"use client";
import { AnimatePresence, motion } from "motion/react";
import { useId, type ReactNode } from "react";
import { Icon } from "./icon";

/** − 2 + quantity stepper; the number rolls when it changes. */
export function Stepper({ value, onChange, min = 0, max = 99, size = "md", labels }: { value: number; onChange: (v: number) => void; min?: number; max?: number; size?: "sm" | "md"; /** what the two buttons are called for screen readers ("Mniej: Margharita ø 30 cm") */ labels?: { less: string; more: string } }) {
  const s = size === "sm" ? "size-9" : "size-11";
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-fg/8 p-1">
      <button type="button" aria-label={labels?.less ?? "−"} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} className={`grid ${s} place-items-center rounded-full bg-card transition active:scale-90 disabled:opacity-40`}>
        <Icon name="minus" size={18} />
      </button>
      <span className="tnum relative grid h-8 w-8 place-items-center overflow-hidden font-semibold" aria-live={labels ? "polite" : undefined}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={value} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
            {value}
          </motion.span>
        </AnimatePresence>
      </span>
      <button type="button" aria-label={labels?.more ?? "+"} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} className={`grid ${s} place-items-center rounded-full bg-accent text-on-accent transition active:scale-90 disabled:opacity-40`}>
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
}

/**
 * Segmented control. The highlight is one shared element that slides and stretches between the
 * options (a spring morph), so switching feels like one continuous shape, not two fades.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className = "",
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; disabled?: boolean }[];
  className?: string;
  size?: "sm" | "md";
}) {
  const id = useId();
  return (
    <div role="tablist" className={`no-scrollbar relative inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-fg/8 p-1 ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={`relative shrink-0 rounded-full font-semibold transition-colors disabled:opacity-40 ${size === "sm" ? "px-3.5 py-2 text-sm" : "px-5 py-2.5"} ${on ? "text-on-accent" : "text-fg/75 hover:text-fg"}`}
          >
            {on && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Round check that draws itself — success screens. */
export function CheckMark({ size = 88 }: { size?: number }) {
  return (
    <motion.svg width={size} height={size} viewBox="0 0 88 88" initial="a" animate="b" aria-hidden="true">
      <motion.circle cx="44" cy="44" r="40" fill="var(--accent)" variants={{ a: { scale: 0 }, b: { scale: 1 } }} transition={{ type: "spring", stiffness: 260, damping: 18 }} />
      <motion.path d="M27 45.5 39 57l23-25" fill="none" stroke="var(--on-accent)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" variants={{ a: { pathLength: 0 }, b: { pathLength: 1 } }} transition={{ delay: 0.25, duration: 0.45, ease: [0.22, 1, 0.36, 1] }} />
    </motion.svg>
  );
}

/** Three bouncing dots for "sending…" states inside buttons. */
export function Dots() {
  return (
    <span className="inline-flex gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <motion.span key={i} className="size-1.5 rounded-full bg-current" animate={{ y: [0, -5, 0] }} transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.12 }} />
      ))}
    </span>
  );
}
