"use client";
import { AnimatePresence, motion, useAnimationControls, useReducedMotion, useScroll, useTransform } from "motion/react";
import { getImageProps } from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { useHalfBuilder } from "@/components/order/half-builder";
import { Icon } from "@/components/ui/icon";
import { lineEm } from "@/lib/fit";
import { render } from "@/lib/photos";
import "./hero.css";

export type HeroPizza = {
  id: string;
  name: string;
  /** the smallest size, grosze */
  price: number;
  /** the pizza from straight above, big (public/media/3d/hero/) */
  src: string;
};

/** a picture of the room for the band above the wall */
export type HeroRoom = {
  src: string;
  /** what must stay in the frame when the band is narrower than the picture (CSS object-position) */
  focus?: string;
};

type Side = 0 | 1;
/** what one side shows, and the half that is on its way out */
type Slot = { cur: number; out: number | null };

const img = (src: string, first: boolean) => getImageProps({ src: render(src), alt: "", width: 1400, height: 1400, sizes: "(max-width: 1023px) 172vw, 70vw", priority: first }).props;
/** the room is a wide picture in a band that is narrower on a phone: 16:9 shown about 180vw wide there */
const roomImg = (src: string, first: boolean) => getImageProps({ src, alt: "", width: 2560, height: 1440, sizes: "(max-width: 1023px) 190vw, 110vw", priority: first, quality: 75 }).props;
const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
/** a half changes by itself this often */
const AUTO = 4300;
/** a picture of the room stays this long */
const ROOM = 6500;
/** the letter-spacing of the title, in em (the same number sizes it: lib/fit.ts) */
const TRACK = 0;
/** the full stop is drawn a little wider (a brick, hero.css): its extra width in em */
const STOP = 0.07;
/** the full stop that ends a line is the one red brick of the screen */
const stop = (line: string) =>
  line.endsWith(".") ? (
    <>
      {line.slice(0, -1)}
      <span className="hero-stop">.</span>
    </>
  ) : (
    line
  );

/**
 * The pictures of the room behind the wall: they cross-fade every few seconds and each drifts
 * closer while it is shown (a transform on the picture, nothing else). Only the first is in the
 * HTML; the next one is fetched a moment before its turn. A tap shows the next at once.
 */
/**
 * `live`: the band is on screen (the drift and the ticks run; CSS stills them for reduced motion).
 * `auto`: the pictures change by themselves (not with reduced motion: then only a tap changes them).
 * Neither changes the first render, so the server's markup is the browser's.
 */
function Room({ rooms, live, auto, alt, next }: { rooms: HeroRoom[]; live: boolean; auto: boolean; alt: string; next: string }) {
  const n = rooms.length;
  const [at, setAt] = useState(0);
  /** the picture that is fading out keeps drifting until it is gone */
  const [prev, setPrev] = useState<number | null>(null);
  /** how many pictures are in the page so far */
  const [have, setHave] = useState(1);
  const go = useCallback(() => {
    setAt((a) => {
      setPrev(a);
      return (a + 1) % n;
    });
    setHave((h) => Math.min(n, Math.max(h, 2)));
  }, [n]);
  useEffect(() => {
    if (n < 2) return;
    const ahead = setTimeout(() => setHave((h) => Math.min(n, Math.max(h, at + 2))), 1500);
    const gone = setTimeout(() => setPrev(null), 1600);
    const turn = live && auto ? setTimeout(go, ROOM) : undefined;
    return () => {
      clearTimeout(ahead);
      clearTimeout(gone);
      clearTimeout(turn);
    };
  }, [at, live, auto, n, go]);

  return (
    <div className="hero-room">
      {rooms.slice(0, have).map((r, i) => (
        <div key={r.src} className={`hero-room-pic ${i === at ? "is-on" : ""} ${i === at || i === prev ? "is-live" : ""}`} style={r.focus ? ({ "--focus": r.focus } as React.CSSProperties) : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img {...roomImg(r.src, i === 0)} alt={i === 0 ? alt : ""} draggable={false} />
        </div>
      ))}
      {n > 1 && (
        <>
          <button type="button" className="hero-room-tap" aria-label={next} onClick={go} />
          <span aria-hidden className={`hero-ticks ${live ? "is-live" : ""}`}>
            {rooms.map((r, i) => (
              <i key={r.src} className={i === at ? "is-on" : ""} />
            ))}
          </span>
        </>
      )}
    </div>
  );
}

/**
 * First screen: the room seen over a castle wall, two words, two buttons, and under them one pizza
 * far too big for the screen. The upper part is a band of pictures of the restaurant itself; the
 * navy brick wall rises in front of it with battlements, the first word stands on the wall and the
 * second is written on it. Only the top of the pizza shows at first: the rest comes with the scroll.
 * The pizza is two halves of two real pizzas from the menu; every few seconds one half is swapped
 * for another (and at once when it is tapped): the old one shoots out, the new one flies in, hangs
 * a finger's width away and slams shut (the travel is CSS, hero.css: sideways on a phone, up and
 * down on a wide screen). Their names stand beside them, and the price of the pair is a sticker
 * that opens the half-and-half builder with exactly these two.
 * Everything that moves is a transform; the first picture and the first two halves are in the HTML.
 */
export function Hero({ pizzas, rooms }: { pizzas: HeroPizza[]; rooms: HeroRoom[] }) {
  const { d, money, href } = useI18n();
  const h = d.home.hero;
  const builder = useHalfBuilder();
  const reduce = useReducedMotion() ?? false;
  const ref = useRef<HTMLElement>(null);
  const seen = useRef(true);
  /** the same as a state, for what is drawn: the room's pictures change only while they are looked at */
  const [onScreen, setOnScreen] = useState(true);
  const n = pizzas.length;
  /** a pizza in two flavours when it can be ordered like that (settings.delivery.halves); otherwise one whole pizza that changes */
  const split = builder.enabled && n > 1;
  const [slots, setSlots] = useState<[Slot, Slot]>([
    { cur: 0, out: null },
    { cur: split ? 1 : 0, out: null },
  ]);
  /** a side keeps its entrance with the page until it is swapped for the first time */
  const [fresh, setFresh] = useState<[boolean, boolean]>([true, true]);
  const [beat, setBeat] = useState(0);
  const cursor = useRef(split ? 1 : 0);
  const turn = useRef<Side>(1);
  const hold = useRef(0);
  const pie = useAnimationControls();
  const pair: [number, number] = [slots[0].cur, slots[1].cur];

  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  // the pizza turns a little as the page leaves (the same markup with reduced motion: it just stays put)
  const rotate = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 26]);

  useEffect(() => {
    const io = new IntersectionObserver(
      ([e]) => {
        seen.current = e.isIntersecting;
        setOnScreen(e.isIntersecting);
      },
      { threshold: 0.3 },
    );
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);

  const swap = useCallback(
    (side: Side) => {
      if (n < (split ? 3 : 2)) return;
      setSlots((now) => {
        // one change at a time: a half that is still leaving finishes first
        if (now[0].out !== null || now[1].out !== null) return now;
        let next = (cursor.current + 1) % n;
        if (split && next === now[side ? 0 : 1].cur) next = (next + 1) % n;
        cursor.current = next;
        const to = (s: Slot): Slot => ({ cur: next, out: s.cur });
        return split ? (side ? [now[0], to(now[1])] : [to(now[0]), now[1]]) : [to(now[0]), to(now[1])];
      });
      setFresh(([l, r]) => (split ? (side ? [l, false] : [false, r]) : [false, false]));
    },
    [n, split],
  );
  /** the old half is out of sight: the new one may come */
  const gone = useCallback((side: Side) => setSlots((now) => (now[side].out === null ? now : side ? [now[0], { ...now[1], out: null }] : [{ ...now[0], out: null }, now[1]])), []);
  const leaving = slots[0].out !== null || slots[1].out !== null;
  useEffect(() => {
    if (!leaving) return;
    // should the animation never report its end (a tab in the background), the new half still comes
    const id = setTimeout(() => {
      gone(0);
      gone(1);
    }, 700);
    return () => clearTimeout(id);
  }, [leaving, gone]);

  // a half changes by itself, left and right in turn, but only while the hero is looked at
  useEffect(() => {
    if (reduce) return;
    const id = setTimeout(() => {
      const idle = Date.now() > hold.current && seen.current && !document.hidden;
      if (!idle) return setBeat((b) => b + 1);
      turn.current = turn.current ? 0 : 1;
      swap(turn.current);
    }, AUTO);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pair[0], pair[1], beat, reduce, swap]);

  // fetch the next two pizzas ahead, so a change never waits for the network
  useEffect(() => {
    const id = setTimeout(() => {
      for (const step of [1, 2]) {
        const next = pizzas[(cursor.current + step) % n];
        if (!next) continue;
        const p = img(next.src, false);
        const pre = new Image();
        if (p.sizes) pre.sizes = p.sizes;
        if (p.srcSet) pre.srcset = p.srcSet;
        pre.src = p.src;
      }
    }, 1400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pair[0], pair[1], pizzas, n]);

  const tap = (side: Side) => {
    hold.current = Date.now() + 9000;
    turn.current = side;
    swap(side);
  };
  // the pizza takes the hit when a half lands
  const clack = () => void pie.start({ scale: [1, 0.984, 1.01, 1], transition: { duration: 0.42, times: [0, 0.22, 0.62, 1], ease: "easeOut" } });

  const [L, R] = [pizzas[pair[0]], pizzas[pair[1]]];
  // the widest line decides the size of both: together they fill the column (lib/fit.ts)
  const lineW = (line: string) => lineEm(line, TRACK) + (line.endsWith(".") ? STOP : 0);
  const fit = (Math.max(lineW(h.title1), lineW(h.title2)) * 1.02).toFixed(3);
  const price = L && R ? Math.max(L.price, R.price) : 0;

  const half = (side: Side) => {
    const { cur, out } = slots[side];
    const p = pizzas[out ?? cur];
    if (!p) return null;
    const way = out !== null ? "hero-half-out" : fresh[side] ? "hero-half-in" : "hero-half-swap";
    return (
      <div
        // one pizza can lie on both sides (the whole-pizza look), so the side is part of the key
        key={`${side}:${p.id}`}
        data-side={side}
        className={`hero-half ${way}`}
        style={side && fresh[side] ? ({ "--d": "0.12s" } as React.CSSProperties) : undefined}
        onAnimationEnd={(e) => {
          if (e.target !== e.currentTarget) return;
          if (out !== null) gone(side);
          else if (!fresh[side] && !reduce) clack();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img {...img(p.src, fresh[side])} alt="" draggable={false} />
      </div>
    );
  };
  const name = (p: HeroPizza) => (
    <AnimatePresence initial={false} mode="wait">
      <motion.span key={p.id} className="inline-block" initial={{ y: "70%", opacity: 0 }} animate={{ y: "0%", opacity: 1 }} exit={{ y: "-70%", opacity: 0 }} transition={{ duration: 0.22, ease: EXPO }}>
        {split ? `½ ${p.name}` : p.name}
      </motion.span>
    </AnimatePresence>
  );
  const tag = "hero-tag hero-rise grid -rotate-12 place-items-center rounded-full text-center transition-[scale] duration-200 active:scale-95";
  const tagText = (
    <span className="leading-none">
      <span className="block text-[0.7em] font-semibold uppercase tracking-[0.12em]">{split ? h.half : d.common.from}</span>
      <span className="hero-tag-price display tnum mt-[0.18em] block text-[1.62em]">{money(price)}</span>
    </span>
  );

  return (
    <section ref={ref} data-theme="navy" className="hero relative isolate flex flex-col overflow-hidden text-fg" style={{ "--fit": fit } as React.CSSProperties}>
      <Room rooms={rooms} live={onScreen} auto={!reduce} alt={h.room} next={h.next} />
      {/* the wall in front of the room: navy brick, battlements on top */}
      <div aria-hidden className="hero-wall battlement" />

      <div className="hero-words wrap relative z-[2] flex flex-col">
        <h1 className="display hero-title flex flex-col">
          {/* the first word rises from behind the wall and stands on it; the second is written on the wall.
              The padding keeps accents and tails inside the masks. */}
          <span className="hero-l1 block self-start overflow-hidden">
            <span className="hero-line block">{stop(h.title1)}</span>
          </span>
          <span className="hero-l2 block self-start overflow-hidden">
            <span className="hero-line block" style={{ "--d": "0.09s" } as React.CSSProperties}>
              {stop(h.title2)}
            </span>
          </span>
        </h1>

        <div className="hero-rise hero-cta mt-4 grid grid-cols-2 gap-2.5 lg:mt-7 lg:flex" style={{ "--d": "0.22s" } as React.CSSProperties}>
          <Link href={href("/zamow")} className="btn btn-lg !px-4">
            <Icon name="bag" size={20} />
            <span className="lg:hidden">{d.common.cta.orderShort}</span>
            <span className="hidden lg:inline">{d.common.cta.order}</span>
          </Link>
          <Link href={href("/rezerwacja")} className="btn btn-lg btn-ghost !px-4">
            <Icon name="calendar" size={20} />
            <span className="lg:hidden">{d.common.cta.reserveShort}</span>
            <span className="hidden lg:inline">{d.common.cta.reserve}</span>
          </Link>
        </div>

        {/* on a wide screen the two names stand beside the pizza, one per line: nothing shifts when one changes */}
        {L && R && (
          <p className="display hero-rise hero-pair hidden flex-col lg:flex" style={{ "--d": "0.5s" } as React.CSSProperties}>
            <span className="block h-[1.16em] overflow-hidden">{name(L)}</span>
            {split && <span className="block h-[1.16em] overflow-hidden">{name(R)}</span>}
          </p>
        )}
      </div>

      {/* the pizza lies under the words and is too big for the screen */}
      <div className="hero-stage">
        {L && R && (
          <>
            <p className={`display hero-names hero-rise lg:hidden ${split ? "" : "hero-names-one"}`} style={{ "--d": "0.5s" } as React.CSSProperties}>
              <span className="hero-name" data-side={0}>
                {name(L)}
              </span>
              {split && (
                <span className="hero-name" data-side={1}>
                  {name(R)}
                </span>
              )}
            </p>
            <div className={`hero-pie ${split ? "" : "hero-pie-whole"}`}>
              <motion.div className="absolute inset-0 will-change-transform" style={{ rotate }}>
                <div className="hero-clack absolute inset-0">
                  <motion.div className="absolute inset-0" animate={pie}>
                    <div aria-hidden className="hero-board" />
                    {half(0)}
                    {half(1)}
                  </motion.div>
                </div>
              </motion.div>
              {split ? (
                <>
                  <button type="button" data-side={0} className="hero-tap" aria-label={`${h.change}: ${L.name}`} onClick={() => tap(0)} />
                  <button type="button" data-side={1} className="hero-tap" aria-label={`${h.change}: ${R.name}`} onClick={() => tap(1)} />
                </>
              ) : (
                <button type="button" data-side={2} className="hero-tap" aria-label={`${h.change}: ${L.name}`} onClick={() => tap(0)} />
              )}
            </div>
            {split ? (
              <button type="button" className={tag} style={{ "--d": "0.7s" } as React.CSSProperties} aria-label={`${h.build}: ½ ${L.name} + ½ ${R.name}, ${money(price)}`} onClick={() => builder.open({ a: L.id, b: R.id })}>
                {tagText}
              </button>
            ) : (
              <Link href={`${href("/menu")}#pizza`} className={tag} style={{ "--d": "0.7s" } as React.CSSProperties}>
                {tagText}
              </Link>
            )}
          </>
        )}
      </div>
    </section>
  );
}
