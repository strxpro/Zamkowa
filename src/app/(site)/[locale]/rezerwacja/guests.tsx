"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";

/**
 * − 2 + for the party size. "lg" is the big one of step 1 (56 px buttons); "sm" sits next to the
 * date on the table step. The number rolls up when the party grows and down when it shrinks.
 */
export function GuestStepper({ value, onChange, min = 1, max, size = "lg", label, fewer, more }: { value: number; onChange: (n: number) => void; min?: number; max: number; size?: "sm" | "lg"; label: string; fewer: string; more: string }) {
  const still = useReducedMotion();
  const [dir, setDir] = useState(1);
  const step = (by: 1 | -1) => {
    setDir(by);
    onChange(Math.min(max, Math.max(min, value + by)));
  };
  const big = size === "lg";
  const btn = `grid shrink-0 place-items-center rounded-full transition-transform duration-150 active:scale-90 disabled:opacity-35 ${big ? "size-14" : "size-11"}`;
  const roll = big ? 26 : 16;
  return (
    <div role="group" aria-label={label} className={`inline-flex items-center rounded-full bg-fg/8 p-1 ${big ? "gap-1.5" : "gap-0.5"}`}>
      <button type="button" aria-label={fewer} disabled={value <= min} onClick={() => step(-1)} className={`${btn} bg-card text-fg`}>
        <Icon name="minus" size={big ? 24 : 18} />
      </button>
      <span className={`relative flex items-center justify-center gap-1.5 overflow-hidden ${big ? "h-14 w-[4.25rem]" : "h-11 w-[3.6rem]"}`} aria-live="polite" aria-atomic="true">
        {!big && <Icon name="users" size={17} className="shrink-0 opacity-70" />}
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.span
            key={value}
            custom={dir}
            className={big ? "display tnum text-[2.6rem] leading-none" : "tnum text-[1.15rem] font-bold leading-none"}
            variants={{
              in: (v: number) => (still ? { opacity: 0 } : { y: v * roll, opacity: 0 }),
              on: { y: 0, opacity: 1 },
              out: (v: number) => (still ? { opacity: 0 } : { y: v * -roll, opacity: 0 }),
            }}
            initial="in"
            animate="on"
            exit="out"
            transition={{ type: "spring", stiffness: 520, damping: 34 }}
          >
            {value}
          </motion.span>
        </AnimatePresence>
      </span>
      <button type="button" aria-label={more} disabled={value >= max} onClick={() => step(1)} className={`${btn} bg-accent text-on-accent`}>
        <Icon name="plus" size={big ? 24 : 18} />
      </button>
    </div>
  );
}
