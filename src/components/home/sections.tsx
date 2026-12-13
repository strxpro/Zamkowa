"use client";
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { LiveMap } from "@/components/map";
import { Accent } from "@/components/ui/accent";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/fill";
import type { DeliveryZone, Settings, Table } from "@/lib/types";
import { useLive } from "@/lib/use-live";
import { useFrames } from "./frames";

const ease = [0.16, 1, 0.3, 1] as const;

/* ───────────────────────── ticker ───────────────────────── */

/** A band of red-painted brick cut like a castle wall, with the delivery facts running across it. */
export function Ticker({ lastOrder }: { lastOrder: string }) {
  const { d } = useI18n();
  const words = d.home.ticker.map((w) => fill(w, { time: lastOrder }));
  return (
    <div data-theme="wine" className="wall battlement relative z-10 -mt-[clamp(16px,2.6vw,30px)] overflow-hidden text-fg">
      <div className="flex w-max animate-marquee items-center pb-4 pt-[calc(var(--tooth)+1rem)] [--marquee-time:38s] hover:[animation-play-state:paused]">
        {[0, 1].map((copy) => (
          <ul key={copy} aria-hidden={copy === 1} className="flex shrink-0 items-center">
            {words.map((w) => (
              <li key={w} className="display display-italic flex items-center whitespace-nowrap text-[clamp(1.5rem,4.4vw,2.6rem)]">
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

/* ───────────────────────── story ───────────────────────── */

const CASTLE = 36;
const castleSrc = (i: number) => `/media/3d/seq/castle/${String(i).padStart(3, "0")}.webp`;

/**
 * A framed photo hanging on the wall from a nail. It swings into place the first time it is seen
 * and straightens for a moment under the pointer.
 */
function Hung({ src, sizes, ratio, tilt = 0, delay = 0, className = "" }: { src: string; sizes: string; ratio: string; /** how crooked it hangs, in degrees */ tilt?: number; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={`frame ${className}`}
      style={{ transformOrigin: "50% -1.8rem" }}
      initial={reduce ? { rotate: tilt } : { rotate: tilt - 9, opacity: 0 }}
      whileInView={{ rotate: tilt, opacity: 1 }}
      whileHover={{ rotate: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ rotate: { type: "spring", stiffness: 55, damping: 4.5, mass: 1.2, delay }, opacity: { duration: 0.5, delay } }}
    >
      <div className="frame-pic" style={{ aspectRatio: ratio }}>
        <Image src={src} alt="" fill sizes={sizes} className="object-cover" />
      </div>
    </motion.div>
  );
}

export function Story({ facts, images, castle }: { facts: string[]; images: string[]; /** the 3D castle turntable is rendered and can be shown */ castle?: boolean }) {
  const { d } = useI18n();
  const s = d.home.story;
  const reduce = useReducedMotion() ?? false;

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
    <section data-theme="brick" className="section wall-raw overflow-hidden [--wall-dim:0.5]">
      <div className="wrap">
        <div className="flex flex-col lg:flex-row lg:items-end lg:gap-12">
          {castle && (
            <motion.div ref={hill} style={reduce || lite ? undefined : { opacity: ghost }} className="-ml-3 mb-2 w-[58vw] max-w-[17rem] shrink-0 md:max-w-[19rem] lg:mb-0" aria-hidden>
              <canvas ref={canvas} width={720} height={720} className="h-auto w-full" />
            </motion.div>
          )}
          <div className="lg:pb-6">
            <p className="eyebrow text-accent" data-reveal>
              {s.eyebrow}
            </p>
            <h2 className="display display-morph t-1 mt-3" data-reveal>
              <Accent>{s.title}</Accent>
            </h2>
            {/* the wall from the logo, drawn in one stroke */}
            <svg viewBox="0 0 300 40" className="mt-8 h-8 w-full max-w-md text-accent" aria-hidden>
              <motion.path d="M2 38V22h26V10h26v12h30V4h28v18h30V4h28v18h30V10h26v12h30V22v16" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 2.2, ease: "easeInOut" }} />
            </svg>
          </div>
        </div>

        <div className="mt-8 grid items-center gap-16 lg:mt-16 lg:grid-cols-[1fr_1.15fr] lg:gap-24">
          <div>
            <p className="lead" data-reveal>
              {s.p1}
            </p>
            <p className="mt-5 text-lg text-muted" data-reveal>
              {s.p2}
            </p>
            {/* three numbers set as big as a house number; the middle one is painted in, the others only outlined */}
            <dl className="mt-10 border-t border-line">
              {facts.map((n, i) => (
                <div key={s.facts[i]} className="flex items-baseline justify-between gap-5 border-b border-line pb-2.5 pt-5" data-reveal style={{ "--i": i } as React.CSSProperties}>
                  <dt className={`display tnum text-[clamp(4.4rem,19vw,6.75rem)] !leading-[0.9] ${i === 1 ? "text-accent" : "type-outline"}`}>{n}</dt>
                  <dd className="max-w-[11ch] text-right text-base leading-snug text-muted">{s.facts[i]}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* three photos of the room, hung on the brick the way they hang in the room */}
          <div>
            <div className="grid grid-cols-[1.3fr_1fr] items-start gap-x-6 gap-y-14 px-2 pt-8 md:gap-x-10 md:px-4">
              <Hung src={images[0]} ratio="3 / 4" tilt={-2} sizes="(max-width: 1024px) 55vw, 30vw" className="row-span-2 mt-10 md:mt-16" />
              <Hung src={images[1]} ratio="4 / 3" tilt={2.5} delay={0.15} sizes="(max-width: 1024px) 40vw, 22vw" />
              <Hung src={images[2]} ratio="1 / 1" tilt={-1.5} delay={0.3} sizes="(max-width: 1024px) 40vw, 22vw" className="-ml-3 md:-ml-6" />
            </div>
            <p className="mt-8 text-sm text-muted">{s.caption}</p>
          </div>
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
          <h2 className="display display-morph t-1 mt-3 lg:!text-[clamp(3.4rem,5.4vw,5.4rem)]" data-reveal>
            <Accent>{r.title}</Accent>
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

        <motion.div data-theme="navy" className="rounded-[2rem] bg-bg p-4 text-fg shadow-[14px_34px_60px_-26px_rgb(20_10_10/0.7)] md:p-6" initial={{ opacity: 0, y: 60, rotate: 1.5 }} whileInView={{ opacity: 1, y: 0, rotate: 0 }} viewport={{ once: true, margin: "0px 0px -10% 0px" }} transition={{ type: "spring", stiffness: 70, damping: 16 }}>
          <div className="flex items-center justify-between gap-3 px-1 pb-4">
            <p className="flex items-center gap-2.5 text-[0.98rem] font-semibold">
              <span className="dot dot-live" style={{ background: "var(--c-ok)", color: "var(--c-ok)" }} />
              {enabled ? fill(r.live, { free, all: snap.tables.length }) : r.note}
            </p>
            <div className="hidden items-center gap-4 text-xs font-medium text-muted sm:flex">
              <span className="flex items-center gap-1.5">
                <i className="h-3 w-3 rounded-[4px] border-2 border-accent-2" />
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
                  <rect x={t.x} y={t.y} width={t.w} height={t.h} rx={round ? Math.min(t.w, t.h) / 2 : 14} strokeWidth="5" className={`transition-[fill,stroke] duration-700 ${taken ? "fill-muted/35 stroke-transparent" : "fill-accent-2/15 stroke-accent-2"}`} />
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

/** Where we deliver, on the real map (OpenStreetMap): the restaurant and the delivery rings around it. */
export function DeliveryTeaser({ zones, payments, restaurant }: { zones: DeliveryZone[]; payments: number; restaurant: { lat: number; lng: number } }) {
  const { d, href, money } = useI18n();
  const t = d.home.delivery;
  const box = useRef<HTMLDivElement>(null);
  // the map (and Leaflet with it) is only fetched when the section comes near the screen
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setNear(true), io.disconnect()), { rootMargin: "60% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const minOrder = zones.length ? Math.min(...zones.map((z) => z.minOrder)) : 0;

  return (
    <section data-theme="oxblood" className="section overflow-hidden">
      <div className="wrap grid items-center gap-14 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
        <div>
          <p className="eyebrow text-accent" data-reveal>
            {t.eyebrow}
          </p>
          <h2 className="display t-1 mt-3 lg:!text-[clamp(3.4rem,5.4vw,5.4rem)]" data-reveal>
            <Accent>{t.title}</Accent>
          </h2>
          <p className="lead mt-6 text-muted" data-reveal>
            {t.lead}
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

        {/* the map hangs on the wall like the pictures do */}
        <motion.div ref={box} className="frame mx-auto mt-8 w-full max-w-[30rem] [--frame:var(--c-oak)]" style={{ transformOrigin: "50% -1.8rem" }} initial={{ opacity: 0, rotate: -5 }} whileInView={{ opacity: 1, rotate: -1 }} viewport={{ once: true, margin: "0px 0px -12% 0px" }} transition={{ type: "spring", stiffness: 60, damping: 6, mass: 1.1 }}>
          <div className="frame-pic aspect-[4/5] bg-cream sm:aspect-square">{near && <LiveMap center={restaurant} zoom={12} restaurant={restaurant} zones={zones.map((z) => ({ radiusKm: z.radiusKm }))} fitTo={["zones"]} still className="h-full w-full" />}</div>
          <div data-theme="paper" className="bg-bg px-1 pb-1 pt-3 text-fg">
            <h3 className="eyebrow text-muted">{t.zones}</h3>
            <ul className="mt-1">
              {zones.map((z) => (
                <li key={z.id} className="flex items-baseline justify-between gap-4 border-b border-line py-2 last:border-0">
                  <span>{z.name}</span>
                  <span className={`tnum font-semibold ${z.fee === 0 ? "text-accent" : ""}`}>{z.fee === 0 ? t.free : money(z.fee)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-muted">
              {minOrder > 0 && `${fill(t.min, { amount: money(minOrder) })} · `}
              {payments > 1 && `${t.pay} · `}
              {t.beyond}
            </p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

