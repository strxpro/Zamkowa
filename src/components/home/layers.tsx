"use client";
import { AnimatePresence, MotionConfig, motion, useAnimationControls, useInView, useReducedMotion, type Easing } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { lineEm } from "@/lib/fit";
import { partSrc } from "@/lib/parts";


/**
 * One layer's flight is a speed-ramped shot: it comes in fast, hangs just above the pizza in slow
 * motion, then slams down. FLY + HANG + DROP are the three parts of that shot, in seconds.
 */
const FLY = 0.26;
const HANG = 0.62;
const DROP = 0.2;
const SHOT = FLY + HANG + DROP;
const RAMP = { duration: SHOT, times: [0, FLY / SHOT, (FLY + HANG) / SHOT, 1], ease: [[0.16, 1, 0.3, 1], "linear", [0.7, 0, 0.84, 0]] as Easing[] };
/** how long each layer has the stage, ms: dough, sauce, cheese, toppings (the whole pizza rests in the last one) */
const SHOW = [1350, 1350, 1350, 3900];
/** the board is empty for a moment before the next round */
const CLEAR = 620;

type Pose = { x?: string; y?: string; scale: number; rotate: number };
/** the layers bottom-up: the pictures each is made of, where a picture comes from and where it hangs before it lands */
const LAYERS: { files: string[]; far: Pose[]; near: Pose[] }[] = [
  { files: ["layer-dough"], far: [{ y: "-82%", scale: 1.55, rotate: -64 }], near: [{ y: "-10%", scale: 1.11, rotate: -9 }] },
  { files: ["layer-sauce-tomato"], far: [{ scale: 0.08, rotate: -260 }], near: [{ scale: 0.9, rotate: -22 }] },
  { files: ["layer-cheese"], far: [{ x: "34%", y: "-76%", scale: 1.45, rotate: 48 }], near: [{ x: "1.5%", y: "-9%", scale: 1.1, rotate: 7 }] },
  {
    files: ["top-salami", "top-mushroom", "top-basil"],
    far: [
      { x: "-46%", y: "-70%", scale: 1.5, rotate: -52 },
      { x: "44%", y: "-74%", scale: 1.5, rotate: 46 },
      { y: "-88%", scale: 1.6, rotate: 20 },
    ],
    near: [
      { x: "-2%", y: "-10%", scale: 1.11, rotate: -6 },
      { x: "2%", y: "-11%", scale: 1.11, rotate: 6 },
      { y: "-12%", scale: 1.12, rotate: 3 },
    ],
  },
];
/** the slow-motion part: a layer keeps this share of its distance to the pizza while it hangs */
const DRIFT = 0.55;
const mix = (near: Pose): Pose => ({ x: near.x ? `${parseFloat(near.x) * DRIFT}%` : undefined, y: near.y ? `${parseFloat(near.y) * DRIFT}%` : undefined, scale: 1 + (near.scale - 1) * DRIFT, rotate: near.rotate * DRIFT });
const frames = (far: Pose, near: Pose) => {
  const hang = mix(near);
  return {
    x: [far.x ?? "0%", near.x ?? "0%", hang.x ?? "0%", "0%"],
    y: [far.y ?? "0%", near.y ?? "0%", hang.y ?? "0%", "0%"],
    scale: [far.scale, near.scale, hang.scale, 1],
    rotate: [far.rotate, near.rotate, hang.rotate, 0],
    opacity: [0, 1, 1, 1],
  };
};
/** a layer lying on the pizza */
const REST = { x: "0%", y: "0%", scale: 1, rotate: 0, opacity: 1 };
const away = (far: Pose) => ({ x: far.x ?? "0%", y: far.y ?? "0%", scale: far.scale, rotate: far.rotate, opacity: 0 });
/** toppings leave one after another */
const STAGGER = 0.13;

/**
 * A pizza far too big for the screen builds itself in a loop: dough, sauce, cheese, toppings (each
 * a 3D render of that layer alone, see scripts/blender/parts.py) fly in, hang, slam down; the pizza
 * takes the hit, turns slowly while it rests, then is whipped off the board. Only transforms and
 * opacity move, and the loop runs only while the scene is on screen. With reduced motion the
 * finished pizza is shown.
 */
export function Layers() {
  const { d, href } = useI18n();
  const l = d.home.layers;
  // the server cannot know this setting: the first render is the server's, the finished pizza comes right after it
  const prefers = useReducedMotion() ?? false;
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const reduce = mounted && prefers;
  const box = useRef<HTMLElement>(null);
  const seen = useInView(box, { amount: 0.3 });
  const [awake, setAwake] = useState(true);
  // -1: empty board, 0…3: that many layers + 1 are down
  const [step, setStep] = useState(-1);
  const hit = useAnimationControls();

  useEffect(() => {
    const vis = () => setAwake(!document.hidden);
    vis();
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);
  const playing = seen && awake && !reduce;
  useEffect(() => {
    if (!playing) return;
    const next = setTimeout(() => setStep((s) => (s >= 3 ? -1 : s + 1)), step < 0 ? CLEAR : SHOW[step]);
    // the pizza takes the hit when the (last) picture of this layer lands
    const last = step < 0 ? 0 : (LAYERS[step].files.length - 1) * STAGGER;
    const land = step < 0 ? 0 : window.setTimeout(() => void hit.start({ scale: [1, 0.965, 1.022, 1], transition: { duration: 0.46, times: [0, 0.22, 0.6, 1], ease: "easeOut" } }), (SHOT + last) * 1000 - 40);
    return () => {
      clearTimeout(next);
      clearTimeout(land);
    };
  }, [playing, step, hit]);

  const down = reduce ? 3 : step;
  const shown = Math.max(0, down);
  // the four names share one size: the longest of them is as wide as the column
  const fit = (Math.max(...l.steps.map((w) => lineEm(w, false, -0.04))) * 1.05).toFixed(3);
  const no = (i: number) => String(i + 1).padStart(2, "0");

  return (
    <section ref={box} data-theme="ink" className="section brick overflow-hidden">
      {/* reduced motion: nothing flies, the pizza just fades in whole */}
      <MotionConfig reducedMotion="user">
      <div className="wrap md:grid md:grid-cols-[minmax(0,0.82fr)_minmax(0,1fr)] md:items-center md:gap-10">
        <div className="relative z-10">
          <h2 className="display t-1 max-w-[11ch]">{l.title}</h2>

          {/* wide screens: the four names in a column; the one being laid is painted in, the others are outlines */}
          <ol className="mt-10 hidden md:block" aria-hidden>
            {l.steps.map((name, i) => (
              <li key={name} className="flex items-baseline gap-5 border-t border-line py-3 last:border-b">
                <span className={`tnum w-8 text-sm font-semibold transition-colors duration-300 ${i === shown ? "text-accent" : "text-muted"}`}>{no(i)}</span>
                <span className={`display text-[clamp(2.8rem,4.6vw,4.8rem)] !leading-[1.05] transition-opacity duration-300 ${i === shown ? "" : "type-outline opacity-45"}`}>{name}</span>
              </li>
            ))}
          </ol>
          <div className="mt-10 hidden md:block">
            <Link href={`${href("/menu")}#pizza`} className="btn btn-lg">
              {l.cta}
              <Icon name="arrow" size={20} />
            </Link>
          </div>
        </div>

        {/* the board: half as wide again as a phone's screen, and cut by the right edge on every screen */}
        <div className="relative -ml-[1vw] aspect-square w-[138vw] max-w-none md:mx-0 md:-mr-[calc(var(--pad)+11vw)] md:mt-0 md:w-[min(64vw,94svh)] md:justify-self-start" aria-hidden>
          <motion.div className="absolute inset-0" initial={false} animate={down < 0 ? { x: "64%", rotate: 150, opacity: 0 } : { x: "0%", rotate: 0, opacity: 1 }} transition={down < 0 ? { duration: 0.5, ease: [0.7, 0, 0.84, 0], opacity: { duration: 0.2, delay: 0.3 } } : { duration: 0.01 }}>
            <motion.div className="absolute inset-0" animate={hit}>
              {/* the finished pizza keeps turning a little: the shot never stands still */}
              <motion.div className="absolute inset-0" initial={false} animate={{ rotate: down === 3 ? 16 : 0 }} transition={down === 3 ? { duration: SHOW[3] / 1000 - SHOT, delay: SHOT + 2 * STAGGER, ease: "linear" } : { duration: 0.01, delay: 0.5 }}>
                {LAYERS.map((layer, i) =>
                  layer.files.map((file, k) => {
                    const on = down >= i;
                    return (
                      <motion.div key={file} className="absolute inset-0 will-change-transform" initial={false} animate={reduce ? REST : on ? frames(layer.far[k], layer.near[k]) : away(layer.far[k])} transition={reduce ? { duration: 0.3 } : on ? { ...RAMP, delay: k * STAGGER } : { duration: 0.01, delay: 0.5 }}>
                        <Part file={file} />
                      </motion.div>
                    );
                  }),
                )}
              </motion.div>
            </motion.div>
          </motion.div>
        </div>

        {/* phones: one name at a time, as wide as the screen, right under the pizza */}
        <div className="fit-box relative z-10 -mt-[6vw] md:hidden">
          <div className="relative overflow-hidden" style={{ "--fit": fit } as React.CSSProperties}>
            <p className="display fit-line invisible !leading-[1.06] [--fit-max:9rem]" aria-hidden>
              {l.steps[0]}
            </p>
            <AnimatePresence initial={false}>
              <motion.p key={shown} className="display fit-line absolute inset-0 !leading-[1.06] !tracking-[-0.04em] [--fit-max:9rem]" initial={{ y: "92%" }} animate={{ y: "0%" }} exit={{ y: "-104%" }} transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}>
                {l.steps[shown]}
              </motion.p>
            </AnimatePresence>
          </div>
          <p className="tnum mt-1 flex items-center gap-3 font-semibold text-muted">
            <span className="text-accent">{no(shown)}</span>
            <span className="h-px flex-1 bg-line" />
            {no(l.steps.length - 1)}
          </p>
          <Link href={`${href("/menu")}#pizza`} className="btn btn-lg btn-block mt-7">
            {l.cta}
            <Icon name="arrow" size={20} />
          </Link>
        </div>
      </div>
      </MotionConfig>
    </section>
  );
}

/** One rendered layer; a file that is missing simply stays out of the picture. */
function Part({ file }: { file: string }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return <Image src={partSrc(file)} alt="" fill sizes="(max-width: 767px) 138vw, 66vw" className="object-contain" draggable={false} onError={() => setGone(true)} />;
}
