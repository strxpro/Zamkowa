"use client";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

/** the first page of a visit opens without the curtain (the hero has its own entrance) */
let visited = false;

/**
 * Page change: a wine-red castle wall drops out of the way and the new page is behind it.
 * A template re-mounts on every navigation, which is exactly when the wall should play.
 */
export default function Template({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const [play] = useState(() => visited);
  useEffect(() => {
    visited = true;
  }, []);

  return (
    <>
      {play && !reduce && (
        <motion.div aria-hidden data-theme="wine" className="battlement pointer-events-none fixed inset-x-0 -top-[4vh] z-[45] h-[108vh] rotate-180 bg-bg" initial={{ y: "0%" }} animate={{ y: "108%" }} transition={{ duration: 0.75, ease: [0.76, 0, 0.24, 1] }} />
      )}
      {children}
    </>
  );
}
