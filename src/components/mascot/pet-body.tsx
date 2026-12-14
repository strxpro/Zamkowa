"use client";
import { AnimatePresence, motion, useAnimate, useMotionValue, useReducedMotion, useSpring, useTransform, useVelocity, type BoundingBox } from "motion/react";
import { useRef, useState, type ReactNode } from "react";
import { Star, Tower, type Look, type Mood, type Pose } from "./tower";

export type Face = { mood: Mood; pose: Pose; look?: Look; facing?: "front" | "back"; walk?: boolean };

/**
 * The tower as a toy: it follows a finger or the mouse 1:1 (it tilts with the speed it is swung
 * at), stretches like rubber at the edge of `limits`, springs back where it stood and wobbles;
 * a tap squashes it and knocks a few stars off. What it then says or does is the owner's call
 * (`onHit`, `onGrab`, `onDrop`). `children` move with it (the footer pet's sign).
 */
export function PetBody({
  face,
  limits,
  onHit,
  onGrab,
  onDrop,
  onTapOther,
  children,
  className = "",
}: {
  face: Face;
  /** how far it may be pulled from where it stands, measured when the finger comes down */
  limits: (self: DOMRect) => Partial<BoundingBox> | false;
  onHit: () => void;
  onGrab: () => void;
  onDrop: () => void;
  /** a tap on a child marked [data-pet-own] (the sign) instead of the tower */
  onTapOther?: () => void;
  children?: ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const dx = useMotionValue(0);
  const dy = useMotionValue(0);
  // swung fast it leans into the move; let go, the spring back makes it rock and settle
  const lean = useSpring(useTransform(useVelocity(dx), [-1800, 0, 1800], [-24, 0, 24], { clamp: true }), { stiffness: 260, damping: 16 });
  const [squash, animate] = useAnimate<HTMLDivElement>();
  const [box, setBox] = useState<Partial<BoundingBox> | false>(false);
  const [bursts, setBursts] = useState<number[]>([]);
  const moved = useRef(false);
  const own = useRef(false);
  const seq = useRef(0);

  const hit = () => {
    if (!reduce && squash.current) void animate(squash.current, { scaleX: [1, 1.16, 0.95, 1.02, 1], scaleY: [1, 0.78, 1.08, 0.98, 1] }, { duration: 0.5, ease: "easeOut" });
    const n = ++seq.current;
    setBursts((b) => [...b.slice(-2), n]);
    onHit();
  };

  return (
    <motion.div
      className={`pet-body ${className}`}
      style={{ x: dx, y: dy, rotate: lean }}
      drag
      dragSnapToOrigin
      dragElastic={0.22}
      dragConstraints={box}
      dragTransition={{ bounceStiffness: 340, bounceDamping: 13 }}
      onPointerDown={(e) => {
        moved.current = false;
        own.current = !!(e.target as HTMLElement).closest("[data-pet-own]");
        setBox(limits(e.currentTarget.getBoundingClientRect()));
      }}
      onDragStart={() => {
        moved.current = true;
        onGrab();
      }}
      onDragEnd={onDrop}
      onTap={() => {
        if (moved.current) return;
        if (own.current && onTapOther) onTapOther();
        else hit();
      }}
    >
      <div ref={squash} style={{ transformOrigin: "50% 96%" }}>
        {children}
        <Tower {...face} />
      </div>
      <AnimatePresence>
        {bursts.map((n) => (
          <Burst key={n} onDone={() => setBursts((b) => b.filter((x) => x !== n))} />
        ))}
      </AnimatePresence>
    </motion.div>
  );
}

/** five stars knocked off the crown */
function Burst({ onDone }: { onDone: () => void }) {
  const stars = [-150, -105, -62, -20, 22];
  return (
    <>
      {stars.map((a, i) => {
        const r = (a * Math.PI) / 180;
        const far = 44 + (i % 2) * 14;
        return (
          <motion.span
            key={a}
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-[14%] block"
            initial={{ x: 0, y: 0, scale: 0.4, opacity: 1, rotate: 0 }}
            animate={{ x: Math.cos(r) * far, y: Math.sin(r) * far, scale: 1, opacity: [1, 1, 0], rotate: a > -90 ? 140 : -140 }}
            transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1], opacity: { duration: 0.72, times: [0, 0.6, 1] } }}
            onAnimationComplete={i === 0 ? onDone : undefined}
          >
            <Star className="pet-star" />
          </motion.span>
        );
      })}
    </>
  );
}
