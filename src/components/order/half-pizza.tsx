"use client";
/**
 * A pizza of two halves: the top-down 3D pictures of two pizzas, each shown through a window as
 * wide as half the picture, with a narrow cut between them. A half nobody has chosen yet is the
 * dashed outline of a pizza.
 *
 * When a half changes, the new one slides in along the cut (the left half comes down, the right
 * one comes up) on a speed ramp: fast, then it settles; the old one is pushed out the same way.
 * Only transforms and opacity move; the windows are static clips. With reduced motion the halves
 * cross-fade.
 *
 * Self-contained (its styles are in half-pizza.css): used as the picture of the half-and-half
 * builder, as the small picture of a half-and-half basket line, and anywhere a page wants one.
 * With `onPick` each half is a button and `active` marks the half that is being filled.
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { DishThumb } from "@/components/site/dish-art";
import { Icon } from "@/components/ui/icon";
import type { Thumb } from "./cart-view";
import "./half-pizza.css";

export type HalfSide = "left" | "right";

type Props = {
  left?: Thumb | null;
  right?: Thumb | null;
  /** CSS width hint for the browser, e.g. "220px" */
  sizes?: string;
  className?: string;
  /** the half that is being filled (the builder) */
  active?: HalfSide | null;
  /** makes each half a button */
  onPick?: (side: HalfSide) => void;
  /** names of the two buttons, for screen readers */
  labels?: Record<HalfSide, string>;
  /** let the halves slide in when the picture first appears (default: they are simply there) */
  enter?: boolean;
  /** load the pictures at once (above the fold) */
  eager?: boolean;
};

const IN = { duration: 0.62, ease: [0.16, 1, 0.3, 1] } as const;
const OUT = { duration: 0.24, ease: [0.6, 0, 0.9, 0.3] } as const;
/** the pizza's rim in the renders: a circle of this radius around the middle of a 100 × 100 picture */
const RIM = 42.6;

export function HalfPizza({ left, right, sizes, className = "", active, onPick, labels, enter = false, eager = false }: Props) {
  const reduce = useReducedMotion() ?? false;
  const sides: [HalfSide, Thumb | null | undefined][] = [
    ["left", left],
    ["right", right],
  ];
  return (
    <span className={`half-pizza ${className}`}>
      {sides.map(([side, thumb]) => {
        // the left half travels down the cut, the right half up: the two shear past each other
        const from = side === "left" ? "-112%" : "112%";
        const to = side === "left" ? "112%" : "-112%";
        const on = active === side;
        return (
          <span key={side} className="half-pizza-side" data-side={side}>
            {!thumb && (
              <svg aria-hidden viewBox="0 0 100 100" className="half-pizza-empty">
                <circle cx="50" cy="50" r={RIM} fill="currentColor" fillOpacity="0.05" stroke="currentColor" strokeOpacity="0.4" strokeWidth="0.9" strokeDasharray="3.2 3.2" />
              </svg>
            )}
            <AnimatePresence initial={enter}>
              {thumb && (
                <motion.span
                  key={thumb.id}
                  aria-hidden
                  className="half-pizza-pic"
                  // Both looks animate the same two values, so the server (which cannot know about
                  // reduced motion) and the browser print the same inline style.
                  initial={reduce ? { y: "0%", opacity: 0 } : { y: from, opacity: 1 }}
                  animate={{ y: "0%", opacity: 1, transition: reduce ? { duration: 0.25 } : IN }}
                  exit={reduce ? { y: "0%", opacity: 0, transition: { duration: 0.2 } } : { y: to, opacity: 1, transition: OUT }}
                >
                  <DishThumb item={thumb} view="render" sizes={sizes} eager={eager} />
                </motion.span>
              )}
            </AnimatePresence>
            {active !== undefined && (
              <svg aria-hidden viewBox="0 0 100 100" className="half-pizza-ring" data-on={on || undefined}>
                <circle cx="50" cy="50" r={RIM + 2.6} fill="none" stroke="currentColor" strokeWidth="2.2" />
              </svg>
            )}
          </span>
        );
      })}
      {onPick &&
        sides.map(([side, thumb]) => (
          <button key={side} type="button" className="half-pizza-tap" data-side={side} aria-pressed={active === side} aria-label={labels?.[side]} onClick={() => onPick(side)}>
            {!thumb && active !== side && (
              <span aria-hidden className="half-pizza-plus">
                <Icon name="plus" size={18} />
              </span>
            )}
          </button>
        ))}
    </span>
  );
}
