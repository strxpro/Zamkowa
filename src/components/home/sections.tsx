"use client";
import { motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { DishArt, DishThumb } from "@/components/site/dish-art";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/fill";
import type { DeliveryZone, MenuItem, Settings, Table } from "@/lib/types";
import { useLive } from "@/lib/use-live";
import { useFrames } from "./frames";

const ease = [0.16, 1, 0.3, 1] as const;

/* ───────────────────────── ticker ───────────────────────── */

/** An amber band cut like a castle wall, with the delivery facts running across it. */
export function Ticker({ lastOrder }: { lastOrder: string }) {
  const { d } = useI18n();
  const words = d.home.ticker.map((w) => fill(w, { time: lastOrder }));
  return (
    <div data-theme="saffron" className="battlement relative z-10 -mt-[clamp(16px,2.6vw,30px)] overflow-hidden bg-bg text-fg">
      <div className="flex w-max animate-marquee items-center pb-4 pt-[calc(var(--tooth)+1rem)] [--marquee-time:38s] hover:[animation-play-state:paused]">
        {[0, 1].map((copy) => (
          <ul key={copy} aria-hidden={copy === 1} className="flex shrink-0 items-center">
            {words.map((w) => (
              <li key={w} className="display flex items-center whitespace-nowrap text-[clamp(1.5rem,4.4vw,2.6rem)]">
                <span className="px-5 md:px-8">{w}</span>
                <svg viewBox="0 0 30 22" className="h-4 w-auto shrink-0 opacity-70 md:h-5" aria-hidden>
                  <path d="M0 22V6h6v5h6V0h6v11h6V6h6v16z" fill="currentColor" />
                </svg>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── menu categories ───────────────────────── */

export type CatRow = { id: string; name: string; count: number; sample: MenuItem };

/**
 * The menu as a column of very large words. With a mouse, the dish of the row under the pointer
 * floats beside it; on a phone every row carries its dish on the right.
 */
export function Cats({ rows, more }: { rows: CatRow[]; more: { id: string; name: string }[] }) {
  const { d, href } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const x = useSpring(useMotionValue(0), { stiffness: 150, damping: 18, mass: 0.6 });
  const y = useSpring(useMotionValue(0), { stiffness: 150, damping: 18, mass: 0.6 });

  return (
    <section data-theme="wine" className="section overflow-hidden">
      <div className="wrap">
        <p className="eyebrow text-accent" data-reveal>
          {d.home.cats.eyebrow}
        </p>
        <h2 className="display display-morph t-1 mt-3 max-w-[12ch]" data-reveal>
          {d.home.cats.title}
        </h2>

        <div
          ref={box}
          className="relative mt-10 md:mt-16"
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse" || !box.current) return;
            const r = box.current.getBoundingClientRect();
            x.set(e.clientX - r.left);
            y.set(e.clientY - r.top);
          }}
          onPointerLeave={() => setHover(null)}
        >
          <ul>
            {rows.map((row, i) => (
              <motion.li key={row.id} initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -8% 0px" }} transition={{ duration: 0.9, ease, delay: i * 0.05 }}>
                <Link href={`${href("/menu")}#${row.id}`} onPointerEnter={(e) => e.pointerType === "mouse" && setHover(i)} className="group flex items-center gap-4 border-t border-line py-4 transition-[padding] duration-700 ease-[var(--ease-expo)] last:border-b md:py-6 md:hover:pl-6">
                  <span className="tnum hidden w-10 text-sm font-semibold text-muted md:block">{String(i + 1).padStart(2, "0")}</span>
                  <span className="display flex-1 text-[clamp(2.5rem,11.5vw,7.2rem)] transition-[font-variation-settings,letter-spacing] duration-700 ease-[var(--ease-expo)] md:group-hover:[font-variation-settings:'SOFT'_100,'WONK'_1,'opsz'_144] md:group-hover:italic">{row.name}</span>
                  <span className="hidden whitespace-nowrap text-sm font-medium text-muted sm:block">{fill(d.home.cats.count, { n: row.count })}</span>
                  <span className="h-16 w-16 shrink-0 transition-transform duration-700 ease-[var(--ease-expo)] group-active:rotate-45 md:hidden">
                    <DishThumb item={row.sample} sizes="64px" className="h-full w-full drop-shadow-[0_10px_14px_rgb(0_0_0/0.35)]" />
                  </span>
                  <Icon name="arrowUpRight" size={34} className="hidden shrink-0 opacity-40 transition-all duration-500 group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:opacity-100 md:block" />
                </Link>
              </motion.li>
            ))}
          </ul>

          {/* the dish that follows the pointer */}
          <motion.div aria-hidden style={{ x, y }} className="pointer-events-none absolute left-0 top-0 z-10 hidden md:block">
            <motion.div className="-ml-36 -mt-36 h-72 w-72 drop-shadow-[0_30px_40px_rgb(0_0_0/0.4)]" animate={{ scale: hover === null ? 0 : 1, rotate: hover === null ? -30 : (hover % 2 ? 8 : -8) }} transition={{ type: "spring", stiffness: 260, damping: 22 }}>
              {hover !== null && <DishThumb key={rows[hover].id} item={rows[hover].sample} sizes="288px" className="h-full w-full" />}
            </motion.div>
          </motion.div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-2.5" data-reveal>
          {more.map((m) => (
            <Link key={m.id} href={`${href("/menu")}#${m.id}`} className="rounded-full border border-line px-4 py-2.5 text-[0.95rem] font-medium transition-colors hover:bg-fg hover:text-bg">
              {m.name}
            </Link>
          ))}
          <Link href={href("/menu")} className="btn ml-auto mt-3 w-full sm:mt-0 sm:w-auto">
            {d.home.cats.all}
            <Icon name="arrow" size={20} />
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── story ───────────────────────── */

const CASTLE = 36;
const castleSrc = (i: number) => `/media/3d/seq/castle/${String(i).padStart(3, "0")}.webp`;

export function Story({ facts, images, castle }: { facts: string[]; images: string[]; /** the 3D castle turntable is rendered and can be shown */ castle?: boolean }) {
  const { d } = useI18n();
  const s = d.home.story;
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const up = useTransform(scrollYProgress, [0, 1], ["9%", "-9%"]);
  const down = useTransform(scrollYProgress, [0, 1], ["-7%", "11%"]);
  // the window frames open as the section scrolls in: flat lintel → gothic arch
  const arch = useTransform(scrollYProgress, [0.05, 0.45], ["1.5rem 1.5rem 1.5rem 1.5rem", "999px 999px 1.5rem 1.5rem"]);

  // the castle turns as it crosses the screen, then fades to a ghost: it is gone, the name stayed
  const hill = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { draw, lite } = useFrames(hill, canvas, { count: CASTLE, src: castleSrc, size: 720, still: reduce, rest: 0 });
  const { scrollYProgress: pass } = useScroll({ target: hill, offset: ["start end", "end start"] });
  const ghost = useTransform(pass, [0, 0.5, 0.78], [1, 1, 0.14]);
  useMotionValueEvent(pass, "change", (v) => {
    if (!reduce && !lite) draw(Math.round(v * 1.25 * (CASTLE - 1)) % CASTLE);
  });

  return (
    <section ref={ref} data-theme="plum" className="section overflow-hidden">
      <div className="wrap grid items-center gap-14 lg:grid-cols-[1fr_1.05fr] lg:gap-20">
        <div>
          {castle && (
            <motion.div ref={hill} style={reduce || lite ? undefined : { opacity: ghost }} className="-ml-3 mb-2 w-[58vw] max-w-[17rem] md:max-w-[21rem]" aria-hidden>
              <canvas ref={canvas} width={720} height={720} className="h-auto w-full" />
            </motion.div>
          )}
          <p className="eyebrow text-accent" data-reveal>
            {s.eyebrow}
          </p>
          <h2 className="display display-morph t-1 mt-3" data-reveal>
            {s.title}
          </h2>
          {/* the wall from the logo, drawn in one stroke */}
          <svg viewBox="0 0 300 40" className="mt-8 h-8 w-full max-w-md text-accent" aria-hidden>
            <motion.path d="M2 38V22h26V10h26v12h30V4h28v18h30V4h28v18h30V10h26v12h30V22v16" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 2.2, ease: "easeInOut" }} />
          </svg>
          <p className="lead mt-8" data-reveal>
            {s.p1}
          </p>
          <p className="mt-5 text-lg text-muted" data-reveal>
            {s.p2}
          </p>
          <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-line pt-7">
            {facts.map((n, i) => (
              <div key={s.facts[i]} data-reveal style={{ "--i": i } as React.CSSProperties}>
                <dt className="display tnum text-[clamp(2.2rem,7vw,4rem)] text-accent">{n}</dt>
                <dd className="mt-1 text-sm leading-snug text-muted">{s.facts[i]}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative">
          <div className="grid grid-cols-[1.25fr_1fr] items-end gap-4 md:gap-6">
            <motion.div style={reduce ? { borderRadius: "999px 999px 1.5rem 1.5rem" } : { y: up, borderRadius: arch }} className="relative aspect-[3/4.4] overflow-hidden">
              <Image src={images[0]} alt="" fill sizes="(max-width: 1024px) 55vw, 30vw" className="object-cover" />
            </motion.div>
            <div className="flex flex-col gap-4 md:gap-6">
              <motion.div style={reduce ? { borderRadius: "999px 999px 1.5rem 1.5rem" } : { y: down, borderRadius: arch }} className="relative aspect-[3/4] overflow-hidden">
                <Image src={images[1]} alt="" fill sizes="(max-width: 1024px) 40vw, 22vw" className="object-cover" />
              </motion.div>
              <motion.div style={reduce ? undefined : { y: down }} className="relative aspect-square overflow-hidden rounded-[1.5rem]">
                <Image src={images[2]} alt="" fill sizes="(max-width: 1024px) 40vw, 22vw" className="object-cover" />
              </motion.div>
            </div>
          </div>
          <p className="mt-5 text-sm text-muted">{s.caption}</p>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── reservation teaser ───────────────────────── */

type MiniTable = Pick<Table, "id" | "label" | "shape" | "x" | "y" | "w" | "h" | "rotation">;
export type FloorSnap = { tables: MiniTable[]; state: Record<string, string>; floor: Pick<Settings["floor"], "width" | "height" | "decor"> };

/** A small live copy of the floor plan: which tables are free this minute. */
export function ReserveTeaser({ initial, enabled }: { initial: FloorSnap; enabled: boolean }) {
  const { d, href } = useI18n();
  const r = d.home.reserve;
  // the booking module's own endpoint; when it is unreachable the server-rendered snapshot stays
  const { data } = useLive<FloorSnap>("/api/floor/live", 15000, initial);
  const snap = data?.tables?.length ? data : initial;
  const free = snap.tables.filter((t) => (snap.state[t.id] ?? "free") === "free" || snap.state[t.id] === "soon").length;

  return (
    <section data-theme="cream" className="section overflow-hidden">
      <div className="wrap grid items-center gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <div>
          <p className="eyebrow text-accent" data-reveal>
            {r.eyebrow}
          </p>
          <h2 className="display display-morph t-1 mt-3" data-reveal>
            {r.title}
          </h2>
          <p className="lead mt-6 text-muted" data-reveal>
            {r.lead}
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center" data-reveal>
            <Link href={href("/rezerwacja")} className="btn btn-lg">
              <Icon name="calendar" size={20} />
              {d.common.cta.reserve}
            </Link>
          </div>
        </div>

        <motion.div data-theme="ink" className="rounded-[2rem] bg-bg p-4 text-fg shadow-[0_40px_80px_-30px_rgb(0_0_0/0.5)] md:p-6" initial={{ opacity: 0, y: 60, rotate: 1.5 }} whileInView={{ opacity: 1, y: 0, rotate: 0 }} viewport={{ once: true, margin: "0px 0px -10% 0px" }} transition={{ type: "spring", stiffness: 70, damping: 16 }}>
          <div className="flex items-center justify-between gap-3 px-1 pb-4">
            <p className="flex items-center gap-2.5 text-[0.98rem] font-semibold">
              <span className="dot dot-live" style={{ background: "var(--c-ok)", color: "var(--c-ok)" }} />
              {enabled ? fill(r.live, { free, all: snap.tables.length }) : r.note}
            </p>
            <div className="hidden items-center gap-4 text-xs font-medium text-muted sm:flex">
              <span className="flex items-center gap-1.5">
                <i className="h-3 w-3 rounded-[4px] border-2 border-accent" />
                {r.legendFree}
              </span>
              <span className="flex items-center gap-1.5">
                <i className="h-3 w-3 rounded-[4px] bg-muted/50" />
                {r.legendTaken}
              </span>
            </div>
          </div>
          <svg viewBox={`0 0 ${snap.floor.width} ${snap.floor.height}`} className="block h-auto w-full rounded-[1.25rem] bg-card" role="img" aria-label={fill(r.live, { free, all: snap.tables.length })}>
            {snap.floor.decor
              .filter((x) => x.kind === "wall" || x.kind === "bar")
              .map((x) => (
                <rect key={x.id} x={x.x} y={x.y} width={x.w} height={x.h} rx={x.kind === "bar" ? 10 : 3} fill="currentColor" opacity={x.kind === "bar" ? 0.16 : 0.22} />
              ))}
            {snap.tables.map((t, i) => {
              const taken = !["free", "soon", undefined].includes(snap.state[t.id]);
              const round = t.shape === "round";
              return (
                <motion.g key={t.id} initial={{ scale: 0, opacity: 0 }} whileInView={{ scale: 1, opacity: 1 }} viewport={{ once: true }} transition={{ type: "spring", stiffness: 220, damping: 16, delay: 0.25 + i * 0.035 }} style={{ transformOrigin: `${t.x + t.w / 2}px ${t.y + t.h / 2}px` }}>
                  <motion.rect x={t.x} y={t.y} width={t.w} height={t.h} rx={round ? Math.min(t.w, t.h) / 2 : 14} strokeWidth="5" animate={{ fill: taken ? "rgb(169 156 151 / 0.4)" : "rgb(251 171 24 / 0.12)", stroke: taken ? "rgb(169 156 151 / 0)" : "rgb(251 171 24 / 1)" }} transition={{ duration: 0.6 }} />
                  <text x={t.x + t.w / 2} y={t.y + t.h / 2} textAnchor="middle" dominantBaseline="central" fontSize="30" fontWeight="700" fill="currentColor" opacity={taken ? 0.45 : 1}>
                    {t.label}
                  </text>
                </motion.g>
              );
            })}
          </svg>
          <p className="px-1 pt-4 text-sm text-muted">{r.note}</p>
        </motion.div>
      </div>
    </section>
  );
}

/* ───────────────────────── delivery teaser ───────────────────────── */

const ROUTE = "M44 250C44 200 96 206 112 176S92 104 150 96s62 46 104 34 30-70 78-84";

/** A phone-sized preview of live tracking: the scooter runs the route while the minutes count down. */
export function DeliveryTeaser({ zones, payments }: { zones: DeliveryZone[]; payments: number }) {
  const { d, href, money } = useI18n();
  const t = d.home.delivery;
  const reduce = useReducedMotion();
  const [p, setP] = useState(0);
  const [seen, setSeen] = useState(false);
  const path = useRef<SVGPathElement>(null);
  const [pos, setPos] = useState({ x: 44, y: 250 });

  // one trip takes 9 s, then the scooter starts again
  useEffect(() => {
    if (!seen || reduce) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const v = ((now - t0) % 10500) / 9000;
      setP(Math.min(1, v));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, reduce]);
  useEffect(() => {
    const el = path.current;
    if (!el) return;
    const at = el.getPointAtLength(el.getTotalLength() * p);
    setPos({ x: at.x, y: at.y });
  }, [p]);

  const minutes = Math.max(1, Math.round(14 * (1 - p)));
  const step = p >= 1 ? 3 : 2;
  const minOrder = zones.length ? Math.min(...zones.map((z) => z.minOrder)) : 0;

  return (
    <section data-theme="forest" className="section overflow-hidden">
      <div className="wrap grid items-center gap-14 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
        <div>
          <p className="eyebrow text-accent" data-reveal>
            {t.eyebrow}
          </p>
          <h2 className="display display-morph t-1 mt-3" data-reveal>
            {t.title}
          </h2>
          <p className="lead mt-6 text-muted" data-reveal>
            {t.lead}
          </p>

          <h3 className="eyebrow mt-10 text-muted" data-reveal>
            {t.zones}
          </h3>
          <ul className="mt-4 grid max-w-xl gap-x-8 sm:grid-cols-2" data-reveal>
            {zones.map((z) => (
              <li key={z.id} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
                <span>{z.name}</span>
                <span className={`tnum font-semibold ${z.fee === 0 ? "text-accent" : ""}`}>{z.fee === 0 ? t.free : money(z.fee)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted" data-reveal>
            {minOrder > 0 && `${fill(t.min, { amount: money(minOrder) })} · `}
            {payments > 1 && `${t.pay} · `}
            {t.beyond}
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row" data-reveal>
            <Link href={href("/zamow")} className="btn btn-lg">
              <Icon name="bag" size={20} />
              {d.common.cta.order}
            </Link>
            <Link href="/track/demo-zamowienie-3" className="btn btn-lg btn-ghost">
              <Icon name="navigation" size={20} />
              {t.demo}
            </Link>
          </div>
        </div>

        <motion.div className="relative mx-auto w-full max-w-[22rem]" initial={{ opacity: 0, y: 70, rotate: -3 }} whileInView={{ opacity: 1, y: 0, rotate: 0 }} viewport={{ once: true, margin: "0px 0px -12% 0px" }} onViewportEnter={() => setSeen(true)} transition={{ type: "spring", stiffness: 70, damping: 15 }}>
          <div data-theme="paper" className="overflow-hidden rounded-[2.6rem] border-[10px] border-[#0d0b0c] bg-bg text-fg shadow-[0_50px_90px_-30px_rgb(0_0_0/0.8)]">
            <div className="px-5 pb-3 pt-5">
              <p className="flex items-center gap-2 text-sm font-semibold text-muted">
                <span className="dot dot-live" style={{ background: "var(--c-ok)", color: "var(--c-ok)" }} />
                {p >= 1 ? t.steps[3] : t.onTheWay}
              </p>
              <p className="display tnum mt-1 text-[3.1rem] leading-none">{p >= 1 ? t.steps[3] : fill(t.eta, { min: minutes })}</p>
            </div>
            <svg viewBox="0 0 370 290" className="block w-full" aria-hidden>
              <rect width="370" height="290" fill="var(--c-cream)" />
              <g stroke="#fff" strokeWidth="13" strokeLinecap="round" fill="none" opacity="0.9">
                <path d="M-10 60h390M-10 150h390M-10 236h390M70-10v310M190-10v310M300-10v310" />
              </g>
              <path d="M0 196c60-30 120 30 190 4s120-40 180-10" stroke="#a9cbe6" strokeWidth="16" fill="none" opacity="0.8" />
              <path ref={path} d={ROUTE} fill="none" stroke="var(--c-ink)" strokeWidth="6" strokeLinecap="round" strokeDasharray="1 12" opacity="0.35" />
              <path d={ROUTE} fill="none" stroke="var(--c-wine)" strokeWidth="6" strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - p} />
              {/* the restaurant */}
              <g transform="translate(44 250)">
                <circle r="17" fill="var(--c-plum)" />
                <path d="M-8 7V-3h3.5v3h3V-7h3v7h3v-3H8V7z" fill="#fff" />
              </g>
              {/* the guest */}
              <g transform="translate(332 46)">
                <circle r="22" fill="var(--c-wine)" opacity="0.18">
                  <animate attributeName="r" values="14;26;14" dur="2.4s" repeatCount="indefinite" />
                </circle>
                <circle r="11" fill="var(--c-wine)" stroke="#fff" strokeWidth="4" />
              </g>
              {/* the scooter */}
              <g transform={`translate(${Math.round(pos.x * 10) / 10} ${Math.round(pos.y * 10) / 10})`}>
                <circle r="19" fill="var(--c-saffron)" stroke="#fff" strokeWidth="4" />
                <g transform="translate(-10 -10) scale(0.84)" fill="none" stroke="var(--c-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="6" cy="17" r="3" />
                  <circle cx="19" cy="17" r="3" />
                  <path d="M9 17h7l2-9h-3M6 14l2-5h6v8" />
                </g>
              </g>
            </svg>
            <ol className="grid grid-cols-4 gap-1.5 px-4 pb-5 pt-4">
              {t.steps.map((label, i) => (
                <li key={label} className="text-center">
                  <span className={`block h-1.5 rounded-full transition-colors duration-500 ${i <= step ? "bg-accent" : "bg-fg/12"}`} />
                  <span className={`mt-2 block text-[0.68rem] font-semibold leading-tight ${i <= step ? "" : "text-muted"}`}>{label}</span>
                </li>
              ))}
            </ol>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/* ───────────────────────── gallery ───────────────────────── */

/** The room in a slow drift of castle-window frames. Drag it, or let it pass. */
export function Gallery({ images }: { images: string[] }) {
  const { d } = useI18n();
  const g = d.home.gallery;
  return (
    <section data-theme="tomato" className="section brick-warm overflow-hidden">
      <div className="wrap">
        <p className="eyebrow" data-reveal>
          {g.eyebrow}
        </p>
        <h2 className="display display-morph t-1 mt-3" data-reveal>
          {g.title}
        </h2>
      </div>
      <div className="no-scrollbar mt-10 overflow-x-auto md:mt-14" data-lenis-prevent-touch>
        <div className="flex w-max animate-marquee gap-4 px-2 [--marquee-time:70s] hover:[animation-play-state:paused] md:gap-6">
          {[...images, ...images].map((src, i) => (
            <div key={`${src}${i}`} className={`relative h-[56vw] max-h-[26rem] shrink-0 overflow-hidden shadow-[0_30px_50px_-24px_rgb(0_0_0/0.7)] ${i % 3 === 0 ? "aspect-[3/4] rounded-[999px_999px_1.5rem_1.5rem]" : i % 3 === 1 ? "aspect-[4/3] rounded-[1.5rem]" : "aspect-square rounded-[50%_50%_1.5rem_1.5rem]"}`}>
              <Image src={src} alt="" fill sizes="(max-width: 768px) 75vw, 34rem" className="object-cover" />
            </div>
          ))}
        </div>
      </div>
      <p className="wrap mt-6 text-sm text-muted">{d.home.story.caption}</p>
    </section>
  );
}

/** Small spinning dish used as a decoration next to headings. */
export function SpinDish({ item, className = "" }: { item: Pick<MenuItem, "id" | "art" | "categoryId">; className?: string }) {
  return (
    <div className={`turn-slow ${className}`} aria-hidden>
      <DishArt item={item} className="h-full w-full" />
    </div>
  );
}
