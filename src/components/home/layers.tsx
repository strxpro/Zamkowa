"use client";
import { Accent } from "@/components/ui/accent";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";

const part = (name: string) => `/media/3d/parts/pizza/${name}.webp`;
/** how long each layer has the stage, ms: dough, sauce, cheese, toppings (the whole pizza rests in the last one) */
const SHOW = [1500, 1500, 1500, 3600];
/** the board is empty for a moment before the next round */
const CLEAR = 650;

type Pose = { opacity: number; y?: string | number; scale?: number; rotate?: number };
/** the four layers bottom-up: where each one comes from, and which pictures it is made of */
const LAYERS: { files: string[]; from: Pose }[] = [
  { files: ["layer-dough"], from: { opacity: 0, y: "-34%", scale: 1.14, rotate: -28 } },
  { files: ["layer-sauce-tomato"], from: { opacity: 0, scale: 0.25, rotate: -120 } },
  { files: ["layer-cheese"], from: { opacity: 0, y: "-30%", scale: 1.12 } },
  { files: ["top-salami", "top-mushroom", "top-basil"], from: { opacity: 0, y: "-36%", scale: 1.18 } },
];
const REST: Pose = { opacity: 1, y: 0, scale: 1, rotate: 0 };

/**
 * A pizza that builds itself in a loop: dough, sauce, cheese, toppings drop onto the board one by
 * one (each is a 3D render of that layer alone, see scripts/blender/parts.py), the pizza rests,
 * then the board is cleared. Only transforms and opacity move, and the loop runs only while the
 * scene is on screen. With reduced motion the finished pizza is shown.
 */
export function Layers() {
  const { d, href } = useI18n();
  const l = d.home.layers;
  const reduce = useReducedMotion() ?? false;
  const box = useRef<HTMLElement>(null);
  const seen = useInView(box, { amount: 0.3 });
  const [awake, setAwake] = useState(true);
  // -1: empty board, 0…3: that many layers + 1 are down
  const [step, setStep] = useState(-1);

  useEffect(() => {
    const vis = () => setAwake(!document.hidden);
    vis();
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);
  const playing = seen && awake && !reduce;
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setStep((s) => (s >= 3 ? -1 : s + 1)), step < 0 ? CLEAR : SHOW[step]);
    return () => clearTimeout(id);
  }, [playing, step]);

  const down = reduce ? 3 : step;
  const shown = Math.max(0, down);

  return (
    <section ref={box} data-theme="ink" className="section brick overflow-hidden">
      <div className="wrap grid items-center gap-6 md:grid-cols-[1fr_1.1fr] md:gap-12">
        <div className="relative z-10">
          <p className="eyebrow text-accent">{l.eyebrow}</p>
          <h2 className="display t-1 mt-2 max-w-[13ch]"><Accent>{l.title}</Accent></h2>

          {/* wide screens: all four layers listed, the current one lit */}
          <ol className="mt-10 hidden gap-1 md:grid">
            {l.steps.map((name, i) => (
              <li key={name} className={`flex items-baseline gap-5 border-t border-line py-4 transition-opacity duration-500 ${i === shown ? "" : "opacity-30"}`}>
                <span className="tnum w-8 text-sm font-semibold text-accent">{String(i + 1).padStart(2, "0")}</span>
                <span className="display text-[2.6rem] leading-none">{name}</span>
                <span className={`ml-auto text-right text-muted transition-opacity duration-500 ${i === shown ? "" : "opacity-0"}`}>{l.lines[i]}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="relative mx-auto aspect-square w-full max-w-[min(86vw,46svh)] md:max-w-[min(44vw,74svh)]" aria-hidden>
          {/* warm light on the board */}
          <div className="absolute inset-[2%] rounded-full bg-[radial-gradient(closest-side,var(--c-sand),transparent)] opacity-25" />
          <motion.div className="absolute inset-0" initial={false} animate={down < 0 ? { opacity: 0, scale: 0.86, rotate: 24 } : { opacity: 1, scale: 1, rotate: 0 }} transition={down < 0 ? { duration: 0.42, ease: [0.5, 0, 0.75, 0] } : { duration: 0.01 }}>
            {LAYERS.map((layer, i) =>
              layer.files.map((file, k) => {
                const on = down >= i;
                return (
                  <motion.div key={file} className="absolute inset-0 will-change-transform" initial={false} animate={on ? REST : layer.from} transition={on ? { type: "spring", stiffness: 150, damping: 15, mass: 0.9, delay: k * 0.16, opacity: { duration: 0.22, delay: k * 0.16 } } : { duration: 0.01, delay: 0.42 }}>
                    <Part file={file} />
                  </motion.div>
                );
              }),
            )}
          </motion.div>
        </div>

        {/* phones: one layer at a time, the name rolls over */}
        <div className="md:hidden">
          <div className="relative h-[5.5rem] overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={shown} className="absolute inset-0" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
                <p className="display text-[2.5rem] leading-none">
                  <span className="tnum mr-3 align-middle font-sans text-sm font-semibold text-accent">{String(shown + 1).padStart(2, "0")}</span>
                  {l.steps[shown]}
                </p>
                <p className="mt-2 text-muted">{l.lines[shown]}</p>
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-1.5" aria-hidden>
            {l.steps.map((name, i) => (
              <span key={name} className={`h-1.5 rounded-full transition-colors duration-500 ${i <= down ? "bg-accent" : "bg-fg/15"}`} />
            ))}
          </div>
        </div>
      </div>
      <div className="wrap mt-8 md:mt-12">
        <Link href={`${href("/menu")}#pizza`} className="btn btn-lg w-full sm:w-auto">
          {l.cta}
          <Icon name="arrow" size={20} />
        </Link>
      </div>
    </section>
  );
}

/** One rendered layer; a file that is missing simply stays out of the picture. */
function Part({ file }: { file: string }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return <Image src={part(file)} alt="" fill sizes="(max-width: 767px) 86vw, 44vw" className="object-contain" draggable={false} onError={() => setGone(true)} />;
}
