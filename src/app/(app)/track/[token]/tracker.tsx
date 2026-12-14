"use client";
/**
 * The guest's tracking screen: one window, as tall as the screen, that never scrolls.
 *
 * The map is the page: the restaurant and the door while the kitchen works, the car gliding
 * between the polled positions once the driver has set off. Over it hangs the lintel of the site
 * with the way back, and the order rides on one card: a sheet at the bottom edge of a phone
 * (pulled up for the order's lines, the bill and the history) or a panel at the left of a wide
 * screen. The colour of its head, the headline, the four bricks and the big minutes follow the
 * state, polled from /api/track/<token> every 4 s.
 *
 * The first paint needs no script: the sheet lies at the bottom with its details left out. Then
 * the page measures itself, makes the sheet as tall as it may get and from there on moves it by
 * transform only. The same measure tells the map which part of it is uncovered (track.css lays
 * the map out around that part, `pad` keeps the pins inside it).
 */
import { AnimatePresence, animate, motion, MotionConfig, useDragControls, useMotionValue, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { useI18n } from "@/components/i18n";
import { LiveMap, type FitTarget } from "@/components/map";
import { remainingRoute, type Route } from "@/components/map/geometry";
import { markRated, rememberTracked } from "@/components/order/active-order";
import { fill, km } from "@/components/order/text";
import { Logo } from "@/components/site/logo";
import { Mark, type Mood } from "@/components/ui/mark";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import type { AfterView } from "@/lib/after";
import type { TrackView } from "@/lib/orders";
import { useLive } from "@/lib/use-live";
import { clock, telHref } from "@/lib/util";
import { AfterCard } from "./after-card";
import { NotifySwitch, notifyNow, useNotify } from "./notify";
import "./track.css";

/** what /api/track/<token> answers: the order, and once it has arrived the card's tip and rating */
export type View = TrackView & { after?: AfterView };

type Phase = "new" | "unpaid" | "accepted" | "preparing" | "readyDelivery" | "readyPickup" | "on_the_way" | "delivered" | "picked_up" | "cancelled";

function phaseOf(v: TrackView): Phase {
  if (v.status === "new") return v.payment.method === "online" && v.payment.status === "unpaid" ? "unpaid" : "new";
  if (v.status === "ready") return v.type === "pickup" ? "readyPickup" : "readyDelivery";
  return v.status;
}

/** colour of the card's head, the sign shown when there are no minutes, and how many bricks are laid */
const look: Record<Phase, { theme: string; mood: Mood; step: number }> = {
  new: { theme: "cream", mood: "sleep", step: -1 },
  unpaid: { theme: "cream", mood: "oops", step: -1 },
  accepted: { theme: "sand", mood: "idle", step: 0 },
  preparing: { theme: "sand", mood: "idle", step: 1 },
  readyDelivery: { theme: "brick", mood: "sleep", step: 1 },
  readyPickup: { theme: "navy", mood: "happy", step: 2 },
  on_the_way: { theme: "navy", mood: "sleep", step: 2 },
  delivered: { theme: "oxblood", mood: "happy", step: 3 },
  picked_up: { theme: "oxblood", mood: "happy", step: 3 },
  cancelled: { theme: "ink", mood: "oops", step: -1 },
};

const soft = [0.22, 1, 0.36, 1] as const;
const spring = { type: "spring", stiffness: 380, damping: 38, mass: 0.9 } as const;

/** the clear band around a scene: a share of the smaller side of a box, plus room for a pin */
const margin = (w: number, h: number, share: number, pin: number) => Math.round(Math.min(w, h) * share) + pin;
/** the page's own measures in pixels; null until the first layout in the browser */
type Geo = { phone: boolean; w: number; h: number; peek: number; top: number; side: number; travel: number; /** height of the map left uncovered */ room: number; /** layouts measured so far */ turn: number };

export function Tracker({ token, initial, paid, tipped }: { token: string; initial: View; paid?: "1" | "0"; /** back from the payment page of a tip for the driver */ tipped?: "ok" | "pending" | "failed" }) {
  const { d, money, locale } = useI18n();
  const T = d.track;
  const toast = useToast();
  const reduce = useReducedMotion();
  const { data, error, refresh } = useLive<View>(`/api/track/${token}`, 4000, initial);
  const v = data ?? initial;
  const phase = phaseOf(v);
  const { theme, mood, step } = look[phase];
  const done = phase === "delivered" || phase === "picked_up";
  const cancelled = phase === "cancelled";
  const moving = phase === "on_the_way";
  const pickup = v.type === "pickup";

  /* the server's clock, ticking: a phone with a wrong time still counts the minutes right */
  const offset = useRef(0);
  const [now, setNow] = useState(() => Date.parse(initial.now));
  useEffect(() => {
    offset.current = Date.parse(v.now) - Date.now();
  }, [v.now]);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset.current);
    tick();
    const id = setInterval(tick, 5000);
    return () => clearInterval(id);
  }, []);

  /* back from the payment page (of the order; a tip's answer is shown in its card) */
  const told = useRef(false);
  useEffect(() => {
    if ((!paid && !tipped) || told.current) return;
    told.current = true;
    if (paid === "1" && initial.payment.status === "paid") toast(T.pay.ok);
    else if (paid) toast(T.pay.failed, { tone: "bad" });
    window.history.replaceState(null, "", window.location.pathname);
  }, [paid, tipped, initial.payment.status, toast, T]);

  /* the moment it arrives while the page is open: the card rises, a phone buzzes, a hidden tab notifies */
  const notify = useNotify(v.code);
  const before = useRef(phase);
  const [rose, setRose] = useState(false);
  useEffect(() => {
    const was = before.current;
    before.current = phase;
    if (was === phase) return;
    const N = d.track.notify;
    if (phase === "delivered" || phase === "picked_up") {
      setRose(true);
      if (document.visibilityState === "visible") navigator.vibrate?.([28, 70, 28]);
      if (notify.state === "on") notifyNow(N.delivered, fill(N.deliveredBody, { code: v.code }), `zk-${v.code}`);
    } else if (phase === "readyPickup" && notify.state === "on") notifyNow(N.ready, fill(N.readyBody, { code: v.code }), `zk-${v.code}`);
  }, [phase, notify.state, d, v.code]);
  // a tab in the background is not polled (useLive): with notifications on, it is asked twice a minute
  useEffect(() => {
    if (notify.state !== "on" || done || cancelled) return;
    const id = setInterval(() => document.visibilityState === "hidden" && void refresh(), 30_000);
    return () => clearInterval(id);
  }, [notify.state, done, cancelled, refresh]);

  /* the site's main button leads back here while the order is alive (never for a sample order) */
  useEffect(() => {
    rememberTracked(token, v);
    // only when the state changes: the view itself is a new object on every poll
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, v.status, v.demo]);

  /* minutes left */
  const eta = useMemo(() => {
    // waiting at the bar is not counted down
    if (done || cancelled || phase === "readyPickup") return null;
    if (moving && typeof v.delivery?.etaMin === "number") return { min: v.delivery.etaMin, at: v.promisedAt };
    if (v.promisedAt) return { min: Math.ceil((Date.parse(v.promisedAt) - now) / 60000), at: v.promisedAt };
    return null;
  }, [done, cancelled, phase, moving, v.delivery?.etaMin, v.promisedAt, now]);
  const usual = !eta && !done && !cancelled && phase !== "unpaid" && v.estimateMin ? v.estimateMin : null;
  // the one big thing: the minutes; an order for later today shows its hour instead of "310"
  const big = eta && eta.min > 0 ? (eta.min < 100 ? { text: String(eta.min), unit: T.eta.min, clock: false, sure: true } : eta.at ? { text: clock(eta.at), unit: "", clock: true, sure: true } : null) : usual ? { text: String(usual), unit: T.eta.min, clock: false, sure: false } : null;
  const left = moving && typeof v.delivery?.distanceM === "number" && v.delivery.distanceM > 0 ? (v.delivery.distanceM >= 950 ? fill(T.eta.left, { km: km(v.delivery.distanceM, locale) }) : fill(T.eta.leftM, { m: Math.round(v.delivery.distanceM / 10) * 10 })) : null;
  const when = eta ? (eta.min > 0 ? [eta.at && !big?.clock ? fill(T.eta.at, { time: clock(eta.at) }) : null, left] : [moving ? T.eta.atDoor : T.eta.soon]).filter((x): x is string => Boolean(x)) : usual ? [T.eta.usual] : [];
  const late = !moving && eta !== null && eta.min < -8;
  const status = T.status[phase];
  // the line under the headline; while the car is on the map the map says it better
  // the card that rises once it has arrived asks for the rating itself
  const card = done && v.after ? v.after : null;
  const text = done ? (card ? null : T.done.text) : late ? T.eta.late : moving ? null : status.text;

  const steps = [T.steps.accepted, T.steps.kitchen, pickup ? T.steps.pickupReady : T.steps.way, pickup ? T.steps.pickedUp : T.steps.delivered];

  /* payment */
  const amount = money(v.total);
  const unpaidOnline = v.payment.method === "online" && v.payment.status === "unpaid";
  const payText = (() => {
    if (v.payment.method === "online") return v.payment.status === "paid" ? fill(v.payment.demo ? T.pay.demo : T.pay.online, { amount }) : T.pay.unpaid;
    if (v.payment.status === "paid") return fill(T.pay.paid, { amount });
    return fill(v.payment.method === "cash" ? (pickup ? T.pay.cashPickup : T.pay.cashDelivery) : pickup ? T.pay.cardPickup : T.pay.cardDelivery, { amount });
  })();

  /* ── the page measures itself ── */
  const root = useRef<HTMLElement>(null);
  const probe = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const sum = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geo | null>(null);
  useLayoutEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const measure = () => {
      if (!root.current || !probe.current || !head.current || !sum.current) return;
      const phone = !wide.matches;
      const top = probe.current.offsetTop;
      const peek = phone ? head.current.offsetHeight + sum.current.offsetHeight : 0;
      const h = root.current.offsetHeight;
      const next = { phone, w: root.current.offsetWidth, h, peek, top, side: phone ? 0 : probe.current.offsetWidth, travel: phone ? Math.max(0, h - top - probe.current.offsetHeight - peek) : 0, room: h - top - peek };
      setGeo((g) => (g && g.phone === next.phone && g.w === next.w && g.h === next.h && g.peek === next.peek && g.top === next.top && g.side === next.side && g.travel === next.travel ? g : { ...next, turn: (g?.turn ?? 0) + 1 }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const el of [root.current, head.current, sum.current]) if (el) ro.observe(el);
    wide.addEventListener("change", measure);
    // a browser without :has() still must not scroll the document
    document.documentElement.classList.add("trk-lock");
    return () => {
      ro.disconnect();
      wide.removeEventListener("change", measure);
      document.documentElement.classList.remove("trk-lock");
    };
  }, []);

  /* ── the sheet (phone): down it shows the state, pulled up the whole order ── */
  const lifted = geo?.phone === true;
  const travel = geo?.travel ?? 0;
  const [open, setOpen] = useState(false);
  const isOpen = lifted && open;
  const y = useMotionValue(0);
  const drag = useDragControls();
  const dragging = useRef(false);
  const dragged = useRef(false);
  const openNow = useRef(false);
  openNow.current = isOpen;
  // the measure changed (another state, a turned phone): the sheet stays where it belongs
  useLayoutEffect(() => {
    if (!dragging.current) y.set(lifted && !openNow.current ? travel : 0);
  }, [lifted, travel, y]);

  const settle = (next: boolean) => {
    setOpen(next);
    if (!next && scroller.current) scroller.current.scrollTop = 0;
    const to = next ? 0 : travel;
    if (reduce) y.set(to);
    else void animate(y, to, spring);
  };
  const toggle = () => {
    if (lifted) settle(!isOpen);
  };
  // the card grew under the finger (another amount, the comment): once it no longer fits beside the
  // map the sheet opens, so it scrolls instead of being cut
  const grow = () => {
    if (!lifted || isOpen) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!root.current || !probe.current || !head.current || !sum.current) return;
        const room = root.current.offsetHeight - probe.current.offsetTop - probe.current.offsetHeight;
        if (head.current.offsetHeight + sum.current.offsetHeight > room) settle(true);
      }),
    );
  };
  // a finger on the head or on the handle pulls the sheet; a control under it keeps its own tap
  const grab = (e: PointerEvent<HTMLElement>) => {
    if (!lifted || (e.target as HTMLElement).closest("a, button, input, label, [role=radio]")) return;
    drag.start(e);
  };
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && settle(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, travel]);

  /* ── the map ── */
  const dest = !pickup && v.address && typeof v.address.lat === "number" && typeof v.address.lng === "number" ? { lat: v.address.lat, lng: v.address.lng } : null;
  const car = moving && v.delivery && typeof v.delivery.lat === "number" && typeof v.delivery.lng === "number" ? { lat: v.delivery.lat, lng: v.delivery.lng, heading: v.delivery.heading } : null;
  const fullRoute = car ? v.delivery?.route : undefined;
  const ahead: Route | null = useMemo(() => {
    if (!car || !dest) return null;
    return fullRoute && fullRoute.length > 1 ? remainingRoute(fullRoute, car) : [[car.lat, car.lng], [dest.lat, dest.lng]];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [car?.lat, car?.lng, dest?.lat, dest?.lng, fullRoute?.length]);
  const staleMin = moving && v.delivery?.updatedAt ? Math.floor((now - Date.parse(v.delivery.updatedAt)) / 60000) : 0;
  // what the map keeps in view: the car and the door on the way, the door once it is there, else the
  // whole trip (on a very short screen two pins would not fit into the strip that is left: the door alone)
  const scene: FitTarget[] = !dest ? ["restaurant"] : car ? ["driver", "customer"] : done || (geo !== null && geo.room < 210) ? ["customer"] : ["restaurant", "customer"];
  // the same targets in the other order make the map fit again: after every change of the layout
  // (the first measure, a taller card, a turned tablet), because the room around the scene has changed
  const fitTo = geo && geo.turn % 2 === 1 ? [...scene].reverse() : scene;
  // the map is laid out with its middle in the middle of the uncovered part (track.css): what it
  // has to keep clear is the same on both sides. LiveMap adds a margin of its own, a share of its
  // smaller side; beside the panel our map is far larger than what is left free, so there that
  // margin is traded for one measured on the free part (or a narrow tablet would show half of Silesia)
  const trade = geo && !geo.phone ? margin(geo.w - geo.side, geo.h - geo.top, 0.1, 24) - margin(geo.w + geo.side, geo.h + geo.top, 0.14, 14) : 0;
  const pad = !geo ? undefined : geo.phone ? { top: Math.max(geo.top, geo.peek) - 16, bottom: Math.max(0, geo.peek - 10) } : { top: geo.top - 20 + trade, bottom: geo.top + trade, left: geo.side + trade, right: geo.side + trade };
  const start = car ?? dest ?? v.restaurant;

  /* the way back: to the page of this site the guest came from, else to the first page */
  const home = `/${locale}`;
  const back = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    try {
      const from = document.referrer ? new URL(document.referrer) : null;
      // the ordering page is empty by now, and a payment page is not ours
      if (!from || from.origin !== window.location.origin || /\/(zamow|track)(\/|$)/.test(from.pathname) || window.history.length < 2) return;
      e.preventDefault();
      window.history.back();
    } catch {
      /* the plain link does it */
    }
  };

  const alive = !done && !cancelled;
  const vars = geo ? ({ "--trk-peek": `${geo.peek}px` } as CSSProperties) : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <main ref={root} className="trk" data-phase={phase} data-open={isOpen || undefined} style={vars}>
        <i ref={probe} aria-hidden className="trk-probe" />

        <div className="trk-map">
          <LiveMap
            center={start}
            zoom={15}
            restaurant={v.restaurant}
            customer={dest}
            driver={car}
            route={ahead}
            trail={fullRoute && fullRoute.length > 1 ? fullRoute : null}
            fitTo={fitTo}
            pad={pad}
            follow={moving}
            glideMs={4200}
            labels={{ customer: T.map.you, driver: v.driver?.name ?? T.map.driver, restaurant: v.restaurant.name }}
          />
        </div>
        <div aria-hidden className="trk-wash" data-on={phase === "unpaid" || cancelled} />

        <header data-theme="paper" className="trk-bar">
          <div aria-hidden className="lintel">
            <div className="lintel-beam wall" />
            <div className="lintel-teeth wall" />
            <div className="lintel-plate wall" />
          </div>
          <div className="trk-bar-row">
            <Link href={home} onClick={back} aria-label={d.common.cta.back} className="trk-back">
              <Icon name="arrowLeft" size={19} strokeWidth={2.1} />
              <span>{d.common.cta.back}</span>
            </Link>
            <Link href={home} aria-label="Zamkowa" className="trk-logo">
              <Logo tone="brand" />
            </Link>
            <p className="trk-id" aria-label={fill(T.order, { code: v.code })}>
              {alive && (
                <span className="trk-id-word">
                  <i aria-hidden className="trk-live" />
                  {T.live}
                </span>
              )}
              <span className="trk-id-code tnum">{v.code}</span>
            </p>
          </div>
          {v.demo && <span className="chip trk-demo">{d.common.demo}</span>}
        </header>

        <motion.section
          className={`trk-sheet ${lifted ? "is-lifted" : ""} ${isOpen ? "is-open" : ""}`}
          style={{ y }}
          drag={lifted ? "y" : false}
          dragControls={drag}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: travel }}
          dragElastic={0.05}
          dragMomentum={false}
          onDragStart={() => {
            dragging.current = true;
            dragged.current = true;
          }}
          onDragEnd={(_, info) => {
            dragging.current = false;
            // a flick decides by its direction (it has to be a real one: fast and more than a twitch), a slow pull by where it stops
            const flick = Math.abs(info.velocity.y) > 400 && Math.abs(info.offset.y) > 16;
            settle(flick ? info.velocity.y < 0 : y.get() < travel / 2);
          }}
          onPointerDownCapture={() => {
            dragged.current = false;
          }}
          onClickCapture={(e) => {
            // the finger that pulled the sheet did not mean to press what it let go of
            if (!dragged.current) return;
            dragged.current = false;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <div ref={scroller} className="trk-scroll">
            {/* ───────── the state: headline, minutes, bricks, the one thing to do ───────── */}
            <div ref={head} data-theme={theme} className="trk-head" onPointerDown={isOpen ? undefined : grab}>
              <div aria-hidden className="trk-grab" onPointerDown={grab} onClick={toggle}>
                <i />
              </div>

              <div className={`trk-status ${card ? "is-done" : ""}`}>
                <div className="min-w-0" aria-live="polite">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div key={phase} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.5, ease: soft }}>
                      <h1 className="display trk-title">{status.title}</h1>
                      {when.length > 0 && (
                        <p className="trk-when">
                          {when.map((w) => (
                            <span key={w}>{w}</span>
                          ))}
                        </p>
                      )}
                      {text && <p className={`trk-text ${cancelled || late || phase === "unpaid" ? "" : "is-extra"}`}>{text}</p>}
                    </motion.div>
                  </AnimatePresence>
                </div>
                <div className="trk-num" hidden={Boolean(card) || undefined}>
                  {big ? (
                    <>
                      <span className={`display tnum trk-digits ${big.clock ? "is-clock" : ""} ${big.sure ? "" : "type-outline"}`}>
                        <AnimatePresence mode="popLayout" initial={false}>
                          <motion.span key={big.text} initial={{ y: "70%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-70%", opacity: 0 }} transition={{ duration: 0.45, ease: soft }}>
                            {big.text}
                          </motion.span>
                        </AnimatePresence>
                      </span>
                      {big.unit && <span className="trk-unit">{big.unit}</span>}
                    </>
                  ) : (
                    <Mark mood={mood} className="trk-mark" />
                  )}
                </div>
              </div>

              {!cancelled && !card && (
                <ol className="trk-rail">
                  {steps.map((label, i) => (
                    <li key={label} className={`trk-step ${i <= step ? "is-laid" : i === step + 1 && phase !== "unpaid" ? "is-next" : ""}`} aria-current={i === step && !done ? "step" : undefined}>
                      <span aria-hidden className="trk-brick" />
                      <span>{label}</span>
                    </li>
                  ))}
                </ol>
              )}

              {moving && v.driver && (
                <div className="trk-act">
                  <div className="trk-driver">
                    <span className="trk-driver-pic">
                      <Icon name="car" size={24} />
                    </span>
                    <div className="min-w-0 flex-1 leading-tight">
                      <p className="truncate font-semibold">{v.driver.name}</p>
                      <p className="truncate text-muted">{staleMin >= 2 ? fill(T.driver.stale, { min: staleMin }) : (v.driver.vehicle ?? T.map.driver)}</p>
                    </div>
                    {v.driver.phone && (
                      <a href={telHref(v.driver.phone)} className="btn btn-sm !min-h-11 shrink-0">
                        <Icon name="phone" size={17} /> {T.driver.call}
                      </a>
                    )}
                  </div>
                </div>
              )}
              {phase === "unpaid" && (
                <div className="trk-act">
                  {/* paying has a page of its own (/pay/<token>): Stripe comes back there, and it knows when it is too late */}
                  <Link href={`/pay/${token}?lang=${locale}`} className="btn btn-lg btn-block">
                    {fill(T.pay.payNow, { amount })}
                  </Link>
                </div>
              )}
              {card && <AfterCard token={token} code={v.code} after={card} pickup={pickup} driver={v.driver?.name} rise={rose} returned={tipped} onGrow={grow} refresh={refresh} />}
              {done && !card && (
                <div className="trk-act">
                  <Link href={`/${locale}/opinie?z=${encodeURIComponent(v.code)}`} onClick={() => markRated(v.code)} className="btn btn-lg btn-block">
                    <Icon name="star" size={20} /> {T.done.rate}
                  </Link>
                  <Link href="/t/zespol" className="btn btn-ghost btn-block">
                    <Icon name="heart" size={19} /> {T.done.tip}
                  </Link>
                </div>
              )}
              {cancelled && (
                <div className="trk-act">
                  <a href={telHref(v.restaurant.phone)} className="btn btn-lg btn-block">
                    <Icon name="phone" size={20} /> {T.call}
                  </a>
                </div>
              )}

              {error && (
                <p className="trk-note" role="status">
                  <Icon name="alert" size={19} className="mt-0.5 shrink-0" /> {T.offline}
                </p>
              )}
            </div>

            {/* ───────── the order itself ───────── */}
            <div data-theme="paper" className="trk-rest">
              <div ref={sum} className="trk-sum" onPointerDown={grab} onClick={toggle}>
                <h2>{T.summary.title}</h2>
                <span className="trk-sum-amount tnum">{amount}</span>
                <button type="button" className="trk-toggle" aria-expanded={isOpen} aria-controls="trk-order" aria-label={isOpen ? T.sheet.close : T.sheet.open}>
                  <Icon name="chevronDown" size={22} />
                </button>
              </div>

              <div id="trk-order" className="trk-body" inert={lifted && !isOpen}>
                <ul>
                  {v.lines.map((l, i) => (
                    <li key={i} className="flex items-start gap-3 border-b border-line py-3 first:border-t">
                      <span className="tnum grid size-8 shrink-0 place-items-center rounded-[var(--r-xs)] bg-fg/8 text-sm font-bold">{l.qty}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-snug">{l.name}</p>
                        {l.note && <p className="text-muted">{l.note}</p>}
                      </div>
                      <span className="tnum shrink-0 font-semibold">{money(l.unitPrice * l.qty)}</span>
                    </li>
                  ))}
                </ul>
                <dl className="mt-3 space-y-1.5 text-muted">
                  {v.packagingFee > 0 && <Line label={T.summary.packaging} value={money(v.packagingFee)} />}
                  {!pickup && <Line label={T.summary.delivery} value={v.deliveryFee > 0 ? money(v.deliveryFee) : T.summary.deliveryFree} />}
                  {v.tip > 0 && <Line label={T.summary.tip} value={money(v.tip)} />}
                  <div className="flex items-baseline justify-between gap-3 pt-1 text-fg">
                    <dt className="font-semibold">{T.summary.total}</dt>
                    <dd className="tnum text-xl font-bold">{amount}</dd>
                  </div>
                </dl>

                <div className={`trk-box mt-5 ${unpaidOnline && !cancelled ? "is-warn" : ""}`}>
                  <Icon name={v.payment.method === "cash" ? "cash" : "card"} size={22} className="mt-0.5 shrink-0" />
                  <p className="min-w-0 font-semibold leading-snug">{payText}</p>
                </div>
                <div className="trk-box">
                  <Icon name={pickup ? "bag" : "pin"} size={22} className="mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{pickup ? `${v.restaurant.name}, ${v.restaurant.street}, ${v.restaurant.city}` : `${v.address?.street ?? ""}, ${v.address?.city ?? ""}`}</p>
                    {v.address?.note && <p className="text-muted">{v.address.note}</p>}
                    <p className="text-muted">
                      {pickup ? T.summary.pickupAt : T.summary.address}
                      {v.when !== "asap" && ` · ${fill(T.eta.scheduled, { time: clock(v.when) })}`}
                    </p>
                  </div>
                </div>
                {v.note && (
                  <div className="trk-box">
                    <Icon name="chat" size={22} className="mt-0.5 shrink-0" />
                    <p className="min-w-0 leading-snug">{v.note}</p>
                  </div>
                )}

                {alive && notify.state && <NotifySwitch state={notify.state} toggle={notify.toggle} pickup={pickup} />}
                {alive && (
                  <p className="mt-4 flex items-start gap-2 text-muted">
                    <Icon name="info" size={19} className="mt-0.5 shrink-0" /> {T.notice}
                  </p>
                )}
                {!cancelled && (
                  <a href={telHref(v.restaurant.phone)} className="btn btn-ghost btn-block mt-5">
                    <Icon name="phone" size={19} /> {T.call}
                  </a>
                )}
                {!alive && (
                  <Link href={`/${locale}/zamow`} className="btn btn-soft btn-block mt-2.5">
                    <Icon name="refresh" size={19} /> {T.again}
                  </Link>
                )}

                <h3 className="eyebrow mt-8 text-muted">
                  {T.history} · {fill(T.summary.placed, { time: clock(v.createdAt) })}
                </h3>
                <ol className="mt-3">
                  {v.history.map((h, i) => (
                    <li key={`${h.status}-${h.at}`} className="relative flex items-center gap-3 pb-3.5 last:pb-0">
                      {i < v.history.length - 1 && <span className="absolute bottom-0 left-[5px] top-4 w-px bg-line" aria-hidden="true" />}
                      <span className={`relative h-[7px] w-[11px] shrink-0 rounded-[1px] ${i === v.history.length - 1 ? "bg-accent" : "bg-fg/25"}`} />
                      <span className={`flex-1 ${i === v.history.length - 1 ? "font-semibold" : "text-muted"}`}>{T.historyLabels[h.status]}</span>
                      <span className="tnum text-muted">{clock(h.at)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </motion.section>
      </main>
    </MotionConfig>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt>{label}</dt>
      <dd className="tnum font-semibold text-fg">{value}</dd>
    </div>
  );
}
