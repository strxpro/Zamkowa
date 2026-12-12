"use client";
import { motion, useMotionValue, useSpring, type Transition } from "motion/react";
import { useEffect, useRef, useState } from "react";

export type Mood = "idle" | "happy" | "shy" | "oops" | "wave" | "sleep";

const spring: Transition = { type: "spring", stiffness: 260, damping: 18 };

/**
 * "Rycerz Zamkowy" — the little knight of ulica Zamkowa. His shield is a pizza and his lance is a
 * pizza peel. Drawn in SVG and driven by a small state machine (the same idea as a Rive character,
 * with no runtime to download): he breathes and blinks on his own, his eyes follow the pointer, and
 * `mood` switches the pose — happy (jumps), shy (hides behind the pizza), oops (shakes his head),
 * wave, sleep (when the restaurant is closed).
 */
export function Mascot({ mood = "idle", className = "", follow = true }: { mood?: Mood; className?: string; follow?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const px = useSpring(useMotionValue(0), { stiffness: 180, damping: 16 });
  const py = useSpring(useMotionValue(0), { stiffness: 180, damping: 16 });
  const [blink, setBlink] = useState(false);

  // eyes follow the pointer (or the last touch)
  useEffect(() => {
    if (!follow) return;
    const move = (e: PointerEvent) => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height * 0.36);
      const d = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, d / 240);
      px.set((dx / d) * 4.5 * reach);
      py.set((dy / d) * 3.5 * reach);
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
    };
  }, [follow, px, py]);

  // blink at irregular intervals
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(
        () => {
          setBlink(true);
          setTimeout(() => setBlink(false), 130);
          loop();
        },
        2200 + Math.random() * 3200,
      );
    };
    loop();
    return () => clearTimeout(t);
  }, []);

  const asleep = mood === "sleep";
  const shy = mood === "shy";
  const happy = mood === "happy";
  const eyeScale = asleep ? 0.08 : blink ? 0.1 : happy ? 0.45 : 1;

  return (
    <svg ref={ref} viewBox="0 0 200 220" className={`block h-auto w-full overflow-visible ${className}`} role="img" aria-label="Rycerz Zamkowy">
      <ellipse cx="100" cy="208" rx="52" ry="7" fill="#1a1317" opacity="0.16" />

      <motion.g animate={happy ? { y: [0, -22, 0, -10, 0] } : { y: 0 }} transition={happy ? { duration: 0.9, ease: "easeOut" } : spring}>
        {/* breathing */}
        <motion.g animate={{ scaleY: [1, asleep ? 1.035 : 1.02, 1] }} transition={{ duration: asleep ? 4.2 : 3, repeat: Infinity, ease: "easeInOut" }} style={{ originX: 0.5, originY: 1 }}>
          {/* legs */}
          <rect x="78" y="166" width="17" height="36" rx="8.5" fill="#1a1317" />
          <rect x="105" y="166" width="17" height="36" rx="8.5" fill="#1a1317" />
          <rect x="72" y="194" width="27" height="12" rx="6" fill="#2c2227" />
          <rect x="101" y="194" width="27" height="12" rx="6" fill="#2c2227" />

          {/* lance: a pizza peel, in the right hand */}
          <motion.g animate={mood === "wave" ? { rotate: [0, -16, 6, -16, 0] } : happy ? { rotate: -14 } : { rotate: 0 }} transition={mood === "wave" ? { duration: 1.6, repeat: Infinity, repeatDelay: 1.2 } : spring} style={{ originX: 0.5, originY: 0.82 }}>
            <rect x="158" y="92" width="6" height="92" rx="3" fill="#8a5a2b" />
            <rect x="145" y="52" width="32" height="46" rx="13" fill="#c08a4f" />
            <rect x="150" y="57" width="22" height="36" rx="9" fill="#d6a468" />
            <path d="M138 126 L160 150" stroke="#6e1b2e" strokeWidth="15" strokeLinecap="round" fill="none" />
            <circle cx="161" cy="150" r="10" fill="#efe6d6" />
          </motion.g>

          {/* tunic */}
          <path d="M60 122 Q100 102 140 122 L147 172 Q100 188 53 172 Z" fill="#6e1b2e" />
          <path d="M55 152 Q100 166 145 152 L146 162 Q100 176 54 162 Z" fill="#e9a83a" />
          <path d="M90 124 h20 v11 q0 10 -10 14 q-10 -4 -10 -14 Z" fill="#e9a83a" />
          <path d="M95.5 129 h9 l-9 12 h9" stroke="#6e1b2e" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />

          {/* head */}
          <motion.g animate={mood === "oops" ? { rotate: [0, -9, 9, -7, 7, 0] } : asleep ? { rotate: 8, y: 3 } : { rotate: 0, y: 0 }} transition={mood === "oops" ? { duration: 0.6 } : spring} style={{ originX: 0.5, originY: 0.95 }}>
            {/* plume */}
            <motion.path d="M100 36 C 94 8, 132 -2, 146 22 C 130 14, 118 20, 112 38 Z" fill="#cf472b" animate={{ rotate: asleep ? 14 : [0, 7, -3, 0] }} transition={asleep ? spring : { duration: 3.6, repeat: Infinity, ease: "easeInOut" }} style={{ originX: 0.1, originY: 0.95 }} />
            <circle cx="100" cy="80" r="47" fill="#efe6d6" />
            <path d="M53 80 a47 47 0 0 1 94 0" fill="#f8f1e4" />
            <path d="M100 33 v22" stroke="#cbbfa9" strokeWidth="5" strokeLinecap="round" />
            <circle cx="58" cy="92" r="3.5" fill="#cbbfa9" />
            <circle cx="142" cy="92" r="3.5" fill="#cbbfa9" />
            {/* visor */}
            <rect x="64" y="60" width="72" height="36" rx="18" fill="#1a1317" />
            {/* eyes */}
            <motion.g animate={{ scaleY: eyeScale }} transition={{ duration: 0.09 }} style={{ originX: 0.5, originY: 0.5 }}>
              <ellipse cx="85" cy="78" rx="9" ry="10" fill="#fffaf1" />
              <ellipse cx="115" cy="78" rx="9" ry="10" fill="#fffaf1" />
              <motion.g style={{ x: px, y: py }}>
                <circle cx="85" cy="79" r="4.6" fill="#1a1317" />
                <circle cx="115" cy="79" r="4.6" fill="#1a1317" />
                <circle cx="86.8" cy="77" r="1.5" fill="#fffaf1" />
                <circle cx="116.8" cy="77" r="1.5" fill="#fffaf1" />
              </motion.g>
            </motion.g>
            {/* blush */}
            <ellipse cx="72" cy="101" rx="6" ry="3.5" fill="#f0b3a4" opacity={happy || shy ? 0.9 : 0} style={{ transition: "opacity .3s" }} />
            <ellipse cx="128" cy="101" rx="6" ry="3.5" fill="#f0b3a4" opacity={happy || shy ? 0.9 : 0} style={{ transition: "opacity .3s" }} />
          </motion.g>

          {/* shield: a pizza, on the left arm — raised in front of the face when shy */}
          <motion.path d="M62 126 L40 150" stroke="#6e1b2e" strokeWidth="15" strokeLinecap="round" fill="none" animate={{ d: shy ? "M62 126 L84 104" : "M62 126 L40 150" }} transition={spring} />
          <motion.g animate={shy ? { x: 64, y: -70, scale: 1.22, rotate: 12 } : happy ? { x: -4, y: -14, rotate: -18, scale: 1 } : { x: 0, y: 0, scale: 1, rotate: 0 }} transition={spring} style={{ originX: 0.5, originY: 0.5 }}>
            <circle cx="36" cy="152" r="29" fill="#d99a3c" />
            <circle cx="36" cy="152" r="23" fill="#cf472b" />
            <circle cx="36" cy="152" r="21" fill="#f3d27a" opacity="0.92" />
            <circle cx="27" cy="145" r="5" fill="#b5341f" />
            <circle cx="45" cy="147" r="5" fill="#b5341f" />
            <circle cx="35" cy="162" r="5" fill="#b5341f" />
            <ellipse cx="38" cy="140" rx="5" ry="2.6" fill="#2f6b3f" transform="rotate(-24 38 140)" />
            <ellipse cx="25" cy="157" rx="5" ry="2.6" fill="#2f6b3f" transform="rotate(30 25 157)" />
            <ellipse cx="47" cy="159" rx="4.5" ry="2.4" fill="#2f6b3f" transform="rotate(-50 47 159)" />
          </motion.g>
        </motion.g>
      </motion.g>

      {asleep && (
        <g fill="currentColor" fontFamily="var(--font-display)" fontWeight="600">
          {[0, 1, 2].map((i) => (
            <motion.text key={i} x={148 + i * 12} y={50 - i * 14} fontSize={14 + i * 5} initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0], y: [50 - i * 14, 38 - i * 14] }} transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.6 }}>
              z
            </motion.text>
          ))}
        </g>
      )}
    </svg>
  );
}
