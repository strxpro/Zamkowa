"use client";
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import Link from "next/link";
import { useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { useFrames } from "./frames";

const FRAMES = 48;
const src = (i: number) => `/media/3d/seq/pizza/${String(i).padStart(3, "0")}.webp`;
/** the pizza is whole at this point of the scroll; the rest of the way it just rests on the board */
const DONE = 0.82;

/**
 * A pinned scene: the pizza hangs in the air in four layers and closes as the page scrolls.
 * The frames are a 3D render sequence drawn on a canvas (see frames.ts). With reduced motion or
 * a data-saver connection only the finished pizza is shown.
 */
export function Layers() {
  const { d, href } = useI18n();
  const l = d.home.layers;
  const reduce = useReducedMotion() ?? false;
  const box = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { draw, lite } = useFrames(box, canvas, { count: FRAMES, src, size: 720, still: reduce, rest: FRAMES - 1 });
  const still = reduce || lite;
  const [step, setStep] = useState(0);
  const { scrollYProgress } = useScroll({ target: box, offset: ["start start", "end end"] });

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    if (still) return;
    const p = Math.min(1, v / DONE);
    draw(Math.round(p * (FRAMES - 1)));
    setStep(Math.min(3, Math.floor(p * 4)));
  });

  const shown = still ? 3 : step;

  return (
    <section ref={box} data-theme="ink" className={`relative bg-bg text-fg ${still ? "" : "h-[280svh] md:h-[340svh]"}`}>
      <div className={`brick ${still ? "section" : "sticky top-0 flex h-[100svh] flex-col justify-center overflow-hidden pb-[var(--dock-h,0px)] pt-[var(--header-h)]"}`}>
        <div className="wrap grid items-center gap-4 md:grid-cols-[1fr_1.1fr] md:gap-12">
          <div className="relative z-10">
            <p className="eyebrow text-accent">{l.eyebrow}</p>
            <h2 className="display mt-2 max-w-[13ch] text-[clamp(2.1rem,8vw,3.2rem)] md:text-[clamp(2.7rem,5.2vw,5.4rem)]">{l.title}</h2>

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

          <div className="relative mx-auto aspect-square w-full max-w-[min(84vw,40svh)] md:max-w-[min(44vw,78svh)]">
            {/* warm light behind the pizza: grows as the layers close */}
            <motion.div aria-hidden className="absolute inset-[8%] rounded-full bg-[radial-gradient(closest-side,var(--c-sand),transparent)] blur-2xl" animate={{ opacity: 0.12 + shown * 0.07, scale: 0.8 + shown * 0.09 }} transition={{ duration: 0.8 }} />
            <canvas ref={canvas} width={720} height={720} className="relative h-full w-full" aria-hidden />
          </div>

          {/* phones: one layer at a time, the name rolls over */}
          <div className="md:hidden">
            <div className="relative h-[5.5rem] overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div key={shown} className="absolute inset-0" initial={{ y: 44, opacity: 0, filter: "blur(6px)" }} animate={{ y: 0, opacity: 1, filter: "blur(0px)" }} exit={{ y: -44, opacity: 0, filter: "blur(6px)" }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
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
                <span key={name} className={`h-1.5 rounded-full transition-colors duration-500 ${i <= shown ? "bg-accent" : "bg-fg/15"}`} />
              ))}
            </div>
          </div>
        </div>
        <div className={`wrap mt-4 transition-opacity duration-500 md:mt-10 ${shown === 3 ? "" : "pointer-events-none opacity-0"}`}>
          <Link href={`${href("/menu")}#pizza`} className="btn btn-lg w-full sm:w-auto">
            {l.cta}
            <Icon name="arrow" size={20} />
          </Link>
        </div>
      </div>
    </section>
  );
}
