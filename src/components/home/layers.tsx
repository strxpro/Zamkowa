"use client";
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";

const FRAMES = 48;
const src = (i: number) => `/media/3d/seq/pizza/${String(i).padStart(3, "0")}.webp`;
/** the pizza is whole at this point of the scroll; the rest of the way it just rests on the board */
const DONE = 0.82;

/**
 * A pinned scene: the pizza hangs in the air in four layers and closes as the page scrolls.
 * The frames are a 3D render sequence drawn on a canvas; they start loading shortly before the
 * section comes into view. With reduced motion (or data saver) only the finished pizza is shown.
 */
export function Layers() {
  const { d, href } = useI18n();
  const l = d.home.layers;
  const reduce = useReducedMotion();
  const [lite, setLite] = useState(false);
  const still = reduce || lite;
  const box = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frames = useRef<(HTMLImageElement | undefined)[]>([]);
  const want = useRef(0);
  const [step, setStep] = useState(0);
  const { scrollYProgress } = useScroll({ target: box, offset: ["start start", "end end"] });

  const draw = useCallback((i: number) => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    // the wanted frame, or the closest one that has arrived
    let img: HTMLImageElement | undefined;
    for (let k = 0; k < FRAMES && !img; k++) img = frames.current[i - k] ?? frames.current[i + k];
    if (!img) return;
    ctx.clearRect(0, 0, 720, 720);
    ctx.drawImage(img, 0, 0, 720, 720);
  }, []);

  useEffect(() => {
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (saver) setLite(true);
    const el = box.current;
    if (!el) return;
    const load = (i: number) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        frames.current[i] = img;
        if (Math.abs(want.current - i) < 3 || i === FRAMES - 1) draw(want.current);
      };
      img.src = src(i);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        if (reduce || saver) {
          want.current = FRAMES - 1;
          load(FRAMES - 1);
          return;
        }
        // first a coarse pass so scrubbing works at once, then the frames in between
        for (let i = 0; i < FRAMES; i += 4) load(i);
        for (let i = 0; i < FRAMES; i++) if (i % 4) load(i);
      },
      { rootMargin: "120% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [draw, reduce]);

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    if (still) return;
    const p = Math.min(1, v / DONE);
    want.current = Math.round(p * (FRAMES - 1));
    draw(want.current);
    setStep(Math.min(3, Math.floor(p * 4)));
  });

  const shown = still ? 3 : step;

  return (
    <section ref={box} data-theme="ink" className={`relative bg-bg text-fg ${still ? "" : "h-[280svh] md:h-[340svh]"}`}>
      <div className={`${still ? "section" : "sticky top-0 flex h-[100svh] flex-col justify-center overflow-hidden pb-[var(--dock-h,0px)] pt-[var(--header-h)]"}`}>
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
            <motion.div aria-hidden className="absolute inset-[8%] rounded-full bg-[radial-gradient(closest-side,var(--c-saffron),transparent)] blur-2xl" animate={{ opacity: 0.12 + shown * 0.07, scale: 0.8 + shown * 0.09 }} transition={{ duration: 0.8 }} />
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
