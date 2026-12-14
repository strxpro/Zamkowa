"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode, Ref } from "react";

/**
 * The bar that holds a step's main action, always within thumb reach: it sticks to the bottom of
 * the screen but never leaves the block it stands in, so a step can keep something (the floor
 * plan) clear of it simply by placing the bar in the block that follows.
 * No blur and no moving shadow: a plain surface that slides (transform + opacity only).
 * `show={false}` slides it away and keeps its room, so nothing jumps when it comes back; what
 * lies under that room can then be touched.
 * `className` goes on the bar and on its gap (a step that has its action somewhere else on a wide
 * screen passes "lg:hidden").
 */
export function Bar({ children, show = true, ref, className = "" }: { children: ReactNode; show?: boolean; ref?: Ref<HTMLDivElement>; className?: string }) {
  const still = useReducedMotion();
  return (
    <>
      {/* the gap above the bar is a sibling, not a margin: a margin would keep the bar that much below the top of its block */}
      <div className={`h-7 ${className}`} aria-hidden="true" />
      <div ref={ref} className={`sticky bottom-[calc(var(--dock-h)+env(safe-area-inset-bottom,0px)+0.75rem)] z-20 min-h-[4.9rem] ${show ? "" : "pointer-events-none"} ${className}`}>
        <AnimatePresence initial={false}>
        {show && (
          <motion.div
            key="bar"
            className="nest rounded-[var(--r-out)] bg-bg p-2 [--inset:0.5rem] [--r-out:var(--r-xl)] shadow-[inset_0_0_0_1px_var(--line),0_16px_30px_-20px_rgb(0_0_0/0.55)]"
            initial={still ? { opacity: 0 } : { opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            exit={still ? { opacity: 0 } : { opacity: 0, y: 28 }}
            transition={{ type: "spring", stiffness: 460, damping: 34 }}
          >
            {children}
          </motion.div>
        )}
        </AnimatePresence>
      </div>
    </>
  );
}
