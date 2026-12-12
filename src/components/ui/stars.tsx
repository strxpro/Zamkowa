"use client";
import { motion } from "motion/react";
import { useState } from "react";

const STAR = "M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5 6.1 20.6l1.2-6.5L2.5 9.5l6.6-.9L12 2.6Z";
const GAP = 2;

function Five({ size }: { size: number }) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" className="shrink-0" fill="currentColor" aria-hidden="true">
          <path d={STAR} />
        </svg>
      ))}
    </>
  );
}

/**
 * Read-only row of stars (fractions allowed: 4.2 fills the fifth star by 20 %).
 * Drawn as a faint row with a clipped full-colour row on top — no SVG gradient ids, so many rows in
 * different colours can share one page (review cards on themed backgrounds).
 */
export function Stars({ value, size = 18, className = "" }: { value: number; size?: number; className?: string }) {
  const v = Math.max(0, Math.min(5, value));
  const whole = Math.floor(v);
  const width = whole * (size + GAP) + (v - whole) * size;
  return (
    <span className={`relative inline-flex shrink-0 items-center ${className}`} style={{ gap: GAP }} role="img" aria-label={`${value} / 5`}>
      <span className="inline-flex items-center opacity-20" style={{ gap: GAP }}>
        <Five size={size} />
      </span>
      <span className="absolute inset-y-0 left-0 inline-flex items-center overflow-hidden" style={{ gap: GAP, width }}>
        <Five size={size} />
      </span>
    </span>
  );
}

/** Big tappable stars. The chosen ones pop one after another (the pop is a spring, the wiggle a timed tween: motion allows only two keyframes on a spring); hovering previews the rating. */
export function StarInput({ value, onChange, size = 52, labels, label }: { value: number; onChange: (v: number) => void; size?: number; labels?: string[]; /** accessible name of the group */ label?: string }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div>
      <div className="flex justify-center gap-1.5" role="radiogroup" aria-label={label} onPointerLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => {
          const delay = n <= value ? (n - 1) * 0.045 : 0;
          return (
            <motion.button
              key={n}
              type="button"
              role="radio"
              aria-checked={value === n}
              aria-label={labels?.[n - 1] ? `${n} / 5 — ${labels[n - 1]}` : `${n} / 5`}
              className="grid place-items-center rounded-full p-1 text-accent-2 outline-offset-4"
              onPointerEnter={(e) => e.pointerType === "mouse" && setHover(n)}
              onClick={() => onChange(n)}
              whileTap={{ scale: 0.82 }}
              animate={{ scale: n <= shown ? 1 : 0.86, rotate: n <= value ? [0, -14, 8, 0] : 0 }}
              transition={{ scale: { type: "spring", stiffness: 420, damping: 16, delay }, rotate: { duration: 0.5, ease: [0.22, 1, 0.36, 1], delay } }}
            >
              <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
                <path d={STAR} fill="currentColor" fillOpacity={n <= shown ? 1 : 0} stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" style={{ transition: "fill-opacity .25s" }} />
              </svg>
            </motion.button>
          );
        })}
      </div>
      {labels && (
        <p className="mt-3 min-h-6 text-center font-semibold" aria-live="polite">
          {shown ? labels[shown - 1] : ""}
        </p>
      )}
    </div>
  );
}
