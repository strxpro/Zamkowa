"use client";
/**
 * The pieces of the till on the ordering page: the rail of its three steps and the bar that
 * keeps the step's main button under the thumb while the step scrolls.
 */
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { fill } from "./text";

/** "Krok 2 z 3" and the three steps as three bricks; a step already reached is a way back to it. */
export function StepRail({ labels, current, reached, onPick }: { labels: string[]; current: number; /** the furthest step the guest has opened */ reached: number; onPick: (step: number) => void }) {
  const { d } = useI18n();
  return (
    <nav aria-label={fill(d.order.checkout.of, { n: current + 1, total: labels.length })}>
      <p className="eyebrow text-accent tnum" aria-live="polite">
        {fill(d.order.checkout.of, { n: current + 1, total: labels.length })}
      </p>
      <ol className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` }}>
        {labels.map((label, i) => {
          const on = i === current;
          const open = i <= reached && !on;
          return (
            <li key={i}>
              <button type="button" disabled={!open} onClick={() => onPick(i)} aria-current={on ? "step" : undefined} className="group flex min-h-11 w-full flex-col gap-2 text-left disabled:cursor-default">
                <span className="relative block h-2 w-full overflow-hidden rounded-[3px] bg-fg/12">
                  {i <= current && <motion.span className={`absolute inset-0 origin-left rounded-[3px] ${on ? "bg-accent" : "bg-fg/55"}`} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} />}
                </span>
                <span className={`truncate text-[0.95rem] font-semibold leading-tight transition-colors ${on ? "text-fg" : open ? "text-muted group-hover:text-fg" : "text-muted/70"}`}>{label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * The step's own bottom bar: sticks to the bottom of the screen while the till is on it, so the
 * main button is always under the thumb. `back` is the quiet round button beside it.
 */
export function StepBar({ back, children }: { back?: () => void; children: ReactNode }) {
  const { d } = useI18n();
  return (
    <div className="sticky bottom-0 z-20 -mx-[var(--pad)] mt-6 bg-bg px-[var(--pad)] pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] pt-3 before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-linear-to-t before:from-bg before:to-transparent lg:-mx-10 lg:px-10 lg:pb-6">
      <div className="flex items-stretch gap-2.5">
        {back && (
          <button type="button" onClick={back} aria-label={d.order.checkout.back} className="btn btn-lg btn-soft aspect-square shrink-0 !px-0">
            <Icon name="arrow" size={20} className="rotate-180" />
          </button>
        )}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
