"use client";
import { AnimatePresence, MotionConfig, motion, useInView, useReducedMotion, type Variants } from "motion/react";
import { getImageProps } from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { DishZoom, type Zoomed } from "@/components/menu/dish-zoom";
import { AddButton } from "@/components/order/add-button";
import { useAddToCart } from "@/components/order/cart-ui";
import { useOptions } from "@/components/order/options-ctx";
import { DishThumb } from "@/components/site/dish-art";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/fill";
import { lineEm } from "@/lib/fit";
import { priceOf, sizeLabel } from "@/lib/menu";
import { render } from "@/lib/photos";
import type { MenuItem } from "@/lib/types";
import "./board.css";

const ease = [0.16, 1, 0.3, 1] as const;
const board: Variants = { off: { rotate: -3.5, opacity: 0, y: -30 }, on: { rotate: 0, opacity: 1, y: 0, transition: { type: "spring", stiffness: 70, damping: 9, mass: 1.1, delayChildren: 0.35, staggerChildren: 0.11 } } };
const draw: Variants = { off: { pathLength: 0, opacity: 0 }, on: { pathLength: 1, opacity: 1, transition: { duration: 1.1, ease: "easeInOut" } } };
const rise: Variants = { off: { opacity: 0, y: 14 }, on: { opacity: 1, y: 0, transition: { duration: 0.6, ease } } };

type Filter = "all" | "veg" | "hot";
const FILTERS: Filter[] = ["all", "veg", "hot"];
const fits = (item: MenuItem, f: Filter) => f === "all" || (f === "veg" ? !!item.tags?.includes("vegetarian") || !!item.tags?.includes("vegan") : !!item.tags?.includes("spicy"));

/** how the name is written: letters flicker for this long, then settle one by one from the left */
const SCRAMBLE = 820;
/** letters of about the same width, so a flickering name keeps its length */
const GLYPHS = "ABCDGHKNOPRSUVXZ";
const PIZZA_SIZES = "(max-width: 767px) 72vw, 400px";

/** A name written in chalk by a hand that cannot decide: random letters, settling left to right. */
function Scramble({ text, play, className }: { text: string; play: number; className: string }) {
  const [shown, setShown] = useState(text);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!play || reduce) {
      setShown(text);
      return;
    }
    const letters = [...text];
    const n = letters.length;
    let raf = 0;
    let frame = 0;
    let out = letters.map((ch) => (/[\p{L}\p{N}]/u.test(ch) ? GLYPHS[(Math.random() * GLYPHS.length) | 0] : ch));
    const t0 = performance.now();
    const tick = (now: number) => {
      const e = now - t0;
      let busy = false;
      // a new random letter about every third frame: flicker, not noise
      const roll = frame++ % 3 === 0;
      out = letters.map((ch, i) => {
        if (!/[\p{L}\p{N}]/u.test(ch) || e >= 200 + (i / Math.max(n - 1, 1)) * (SCRAMBLE - 200)) return ch;
        busy = true;
        return roll ? GLYPHS[(Math.random() * GLYPHS.length) | 0] : out[i];
      });
      setShown(out.join(""));
      if (busy) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [play, text, reduce]);
  return (
    <span aria-hidden className={className}>
      {shown}
    </span>
  );
}

/** a chalk die: it rolls on the button while the board is drawing */
function Die({ rolling }: { rolling: boolean }) {
  return (
    <motion.svg viewBox="0 0 32 32" className="board-die" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden animate={rolling ? { rotate: [0, 200, 360] } : { rotate: 0 }} transition={rolling ? { duration: 0.7, ease: "easeInOut", repeat: 1 } : { duration: 0 }}>
      <path d="M8.5 4.5h15a4 4 0 0 1 4 4v15a4 4 0 0 1-4 4h-15a4 4 0 0 1-4-4v-15a4 4 0 0 1 4-4z" />
      <circle cx="11" cy="11" r="1.4" fill="currentColor" />
      <circle cx="16" cy="16" r="1.4" fill="currentColor" />
      <circle cx="21" cy="21" r="1.4" fill="currentColor" />
    </motion.svg>
  );
}

/** the next pizza's picture is asked for before it is drawn, so it lands already painted */
function preload(item: MenuItem | undefined) {
  if (!item?.image || typeof window === "undefined") return;
  const { props } = getImageProps({ src: render(item.image), alt: "", width: 900, height: 900, sizes: PIZZA_SIZES });
  const img = new window.Image();
  if (props.sizes) img.sizes = props.sizes;
  if (props.srcSet) img.srcset = props.srcSet;
  img.src = props.src;
}

const shuffle = <T,>(list: T[]) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/**
 * "Can't decide? Draw one." The chalkboard on the brick wall picks a pizza for a guest who cannot
 * choose: its name is written in flickering chalk letters that settle one by one, the pizza spins
 * in and slams down, and its sizes can go straight into the basket. Once when the board comes into
 * view, then on every tap; a shuffle bag never repeats a pizza before all of them had their turn.
 * In the margin: short notes that are true because they are read from the menu and the settings.
 */
export function MenuBoard({ pizzas, notes }: { pizzas: MenuItem[]; notes: string[] }) {
  const { d, t, money, href, locale } = useI18n();
  const b = d.home.board;
  const addToCart = useAddToCart();
  const options = useOptions();
  const [pick, setPick] = useState<MenuItem | null>(null);
  const [play, setPlay] = useState(0);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);
  const bag = useRef<{ filter: Filter; ids: string[] }>({ filter: "all", ids: [] });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const area = useRef<HTMLDivElement>(null);
  const seen = useInView(area, { once: true, amount: 0.35 });
  const reduce = useReducedMotion();

  const counts = { all: pizzas.length, veg: pizzas.filter((p) => fits(p, "veg")).length, hot: pizzas.filter((p) => fits(p, "hot")).length };
  const shownFilters = FILTERS.filter((f) => f === "all" || counts[f] >= 2);

  /** the next pizza out of the bag (refilled, shuffled, when it runs empty) */
  const take = useCallback(
    (f: Filter, current: string | undefined) => {
      const pool = pizzas.filter((p) => fits(p, f));
      if (!pool.length) return undefined;
      if (bag.current.filter !== f || !bag.current.ids.length) {
        const ids = shuffle(pool.map((p) => p.id));
        // never the same one twice in a row, also across a refill
        if (ids.length > 1 && ids[0] === current) ids.push(ids.shift() as string);
        bag.current = { filter: f, ids };
      }
      const id = bag.current.ids.shift();
      preload(pizzas.find((p) => p.id === bag.current.ids[0]));
      return pizzas.find((p) => p.id === id);
    },
    [pizzas],
  );

  const roll = useCallback(
    (f: Filter = filter) => {
      if (busy) return;
      const next = take(f, pick?.id);
      if (!next) return;
      preload(next);
      setPick(next);
      setPlay((n) => n + 1);
      setBusy(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setBusy(false), reduce ? 250 : SCRAMBLE + 260);
    },
    [busy, filter, pick, reduce, take],
  );

  // the board draws once by itself when it has swung into view
  useEffect(() => {
    if (!seen || pick) return;
    const id = setTimeout(() => roll("all"), reduce ? 0 : 650);
    return () => clearTimeout(id);
  }, [seen, pick, roll, reduce]);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!pizzas.length) return null;
  const name = pick ? t(pick.name) : "";
  // "Góralska (sezonowa)": the name is written big, what stands in brackets small under it
  const [, big = name, aside = ""] = name.match(/^(.+?)\s*\((.+)\)\s*$/) ?? [];
  const add = (item: MenuItem, variantId = item.variants?.[0]?.id, qty = 1) => addToCart(item, variantId, qty);
  const sizes = pick ? (pick.variants?.length ? pick.variants : [undefined]) : [];

  return (
    <section data-theme="brick" className="section wall-raw overflow-hidden [--wall-dim:0.5]">
      <div className="wrap">
        {/* reduced motion: nothing travels or spins, the chalk only fades (and the markup stays the same as on the server) */}
        <MotionConfig reducedMotion="user">
          <motion.div data-theme="ink" className="chalkboard board mx-auto mt-6 max-w-[64rem]" style={{ transformOrigin: "50% -2rem" }} variants={board} initial="off" whileInView="on" viewport={{ once: true, margin: "0px 0px -18% 0px" }}>
            <h2 className="script chalk -rotate-2 text-center text-[clamp(2rem,8.6vw,3.6rem)] leading-[1.1]">{b.title}</h2>
            <svg viewBox="0 0 300 14" className="chalk mx-auto mt-3 w-[min(70%,18rem)]" fill="none" aria-hidden>
              <motion.path variants={draw} d="M4 8c22-7 38 6 60 0s38-7 60-1 38 6 60 0 38-6 60 0 34 5 52-1" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            </svg>

            <div ref={area} className="board-draw mt-5 md:mt-8">
              {/* the pizza: spins away, the next one spins in and slams down; a tap shows it up close */}
              <div className="board-pizza">
                <AnimatePresence mode="wait" initial={false}>
                  {pick ? (
                    <motion.button
                      key={pick.id}
                      type="button"
                      onClick={(e) => setZoomed({ item: pick, from: e.currentTarget })}
                      aria-label={`${d.menu.details}: ${name}`}
                      className="dish-shadow absolute inset-0 block transition-transform duration-300 active:scale-95"
                      initial={{ rotate: -260, scale: 0.35, opacity: 0 }}
                      animate={{ rotate: 0, scale: 1, opacity: 1, transition: { type: "spring", stiffness: 190, damping: 15, mass: 0.9, delay: 0.32 } }}
                      exit={{ rotate: 200, scale: 0.35, opacity: 0, transition: { duration: 0.28, ease: [0.5, 0, 0.75, 0] } }}
                    >
                      <DishThumb item={pick} view="render" eager sizes={PIZZA_SIZES} className="h-full w-full" />
                    </motion.button>
                  ) : (
                    <motion.svg key="?" viewBox="0 0 200 200" className="chalk-soft absolute inset-[6%]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.2 } }}>
                      <motion.path variants={draw} d="M100 12c50-2 88 36 88 86s-37 90-88 90S12 150 12 100 52 14 104 12" />
                      <motion.path variants={draw} d="M78 78c0-14 10-24 24-24s23 9 23 21c0 16-24 18-24 36M101 134v2" strokeWidth="9" />
                    </motion.svg>
                  )}
                </AnimatePresence>
              </div>

              <div className="board-text">
                {/* the name: as wide as its column, never taller than its box, so nothing below it moves */}
                <p className="board-name fit-box" style={{ ["--fit" as string]: (pick ? lineEm(big, 0.012) : 3).toFixed(3) }}>
                  {pick ? <Scramble text={big} play={play} className="fit-line display chalk block leading-none" /> : <span className="fit-line display chalk-soft block leading-none">???</span>}
                  <span className="sr-only" aria-live="polite">
                    {pick && !busy ? fill(b.result, { name }) : ""}
                  </span>
                </p>
                <div className="board-info">
                <AnimatePresence mode="wait" initial={false}>
                  {pick && (
                    <motion.div key={pick.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.4, ease, delay: reduce ? 0 : SCRAMBLE / 1000 - 0.2 } }} exit={{ opacity: 0, transition: { duration: 0.15 } }}>
                      {aside && <p className="script chalk-warm mt-1 text-[1.15rem] leading-tight">{aside}</p>}
                      <p className="board-desc chalk-soft">{t(pick.description)}</p>
                      {/* two sizes share one row in halves, so a long price never pushes one under the other */}
                      <div className={`mt-4 ${sizes.length === 2 ? "mx-auto grid max-w-[26rem] grid-cols-2 gap-2 md:mx-0" : "flex flex-wrap justify-center gap-2 md:justify-start"}`}>
                        {sizes.map((v) => (
                          <AddButton key={v?.id ?? "one"} look="price" asks={options.asks(pick)} full={sizes.length === 2} itemId={pick.id} variantId={v?.id} name={[name, sizeLabel(pick, v, locale)].filter(Boolean).join(" ")} label={sizeLabel(pick, v, locale)} price={money(priceOf(pick, v?.id))} onAdd={() => add(pick, v?.id)} />
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                </div>

                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-center md:justify-start">
                  <button type="button" onClick={() => roll()} aria-busy={busy} className="btn btn-lg board-btn">
                    <Die rolling={busy && !reduce} />
                    <span className="script text-[1.35rem] leading-none">{pick ? b.again : b.draw}</span>
                  </button>
                  <Link href={href("/menu")} className="chalk chalk-pill inline-flex min-h-12 items-center justify-center gap-2 px-5 font-semibold">
                    {d.home.cats.all}
                    <Icon name="arrow" size={18} />
                  </Link>
                </div>
                {shownFilters.length > 1 && (
                  <motion.div variants={rise} role="group" aria-label={b.of} className="mt-4 flex flex-wrap justify-center gap-1.5 md:justify-start md:gap-2">
                    {shownFilters.map((f) => (
                      <button
                        key={f}
                        type="button"
                        aria-pressed={filter === f}
                        onClick={() => {
                          setFilter(f);
                          roll(f);
                        }}
                        className="board-chip chalk chalk-pill"
                      >
                        {b[f]}
                        <span className="tnum opacity-60">{counts[f]}</span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </div>
            </div>

            {notes.length > 0 && (
              <motion.ul variants={rise} className="board-notes">
                {notes.map((note, i) => (
                  <li key={i} className="board-note script chalk-warm" style={{ rotate: `${[-1.6, 1.2, -0.8, 1.6][i % 4]}deg` }}>
                    <svg viewBox="0 0 20 20" className="board-star" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                      <path d="M10 2v16M3 6l14 8M17 6L3 14" />
                    </svg>
                    {note}
                  </li>
                ))}
              </motion.ul>
            )}
          </motion.div>
        </MotionConfig>
      </div>
      <DishZoom zoomed={zoomed} onClose={() => setZoomed(null)} onAdd={add} />
    </section>
  );
}
