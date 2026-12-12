"use client";
/**
 * The guest's tracking screen. Polls /api/track/<token> every 4 s; the headline, the colour of the
 * screen, the progress rail and the big minutes morph from state to state, and while the driver is
 * on the way the map shows the car gliding between the polled positions.
 */
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { LiveMap } from "@/components/map";
import { remainingRoute, type Route } from "@/components/map/geometry";
import { fill, km } from "@/components/order/text";
import { Logo } from "@/components/site/logo";
import { Mascot, type Mood } from "@/components/site/mascot";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import type { TrackView } from "@/lib/orders";
import { api, useLive } from "@/lib/use-live";
import { clock, telHref } from "@/lib/util";

type Phase = "new" | "unpaid" | "accepted" | "preparing" | "readyDelivery" | "readyPickup" | "on_the_way" | "delivered" | "picked_up" | "cancelled";

function phaseOf(v: TrackView): Phase {
  if (v.status === "new") return v.payment.method === "online" && v.payment.status === "unpaid" ? "unpaid" : "new";
  if (v.status === "ready") return v.type === "pickup" ? "readyPickup" : "readyDelivery";
  return v.status;
}

/** colour of the screen, the knight's mood and how far the rail is filled (index of the reached step) */
const look: Record<Phase, { theme: string; mood: Mood; step: number }> = {
  new: { theme: "cream", mood: "idle", step: -1 },
  unpaid: { theme: "cream", mood: "shy", step: -1 },
  accepted: { theme: "saffron", mood: "wave", step: 0 },
  preparing: { theme: "saffron", mood: "idle", step: 1 },
  readyDelivery: { theme: "tomato", mood: "wave", step: 1 },
  readyPickup: { theme: "forest", mood: "happy", step: 2 },
  on_the_way: { theme: "plum", mood: "happy", step: 2 },
  delivered: { theme: "forest", mood: "happy", step: 3 },
  picked_up: { theme: "forest", mood: "happy", step: 3 },
  cancelled: { theme: "ink", mood: "oops", step: -1 },
};

const soft = [0.22, 1, 0.36, 1] as const;

export function Tracker({ token, initial, paid }: { token: string; initial: TrackView; paid?: "1" | "0" }) {
  const { d, money, locale } = useI18n();
  const T = d.track;
  const toast = useToast();
  const { data, error, refresh } = useLive<TrackView>(`/api/track/${token}`, 4000, initial);
  const v = data ?? initial;
  const phase = phaseOf(v);
  const { theme, mood, step } = look[phase];
  const done = phase === "delivered" || phase === "picked_up";
  const cancelled = phase === "cancelled";
  const moving = phase === "on_the_way";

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

  /* back from the payment page */
  const told = useRef(false);
  useEffect(() => {
    if (!paid || told.current) return;
    told.current = true;
    if (paid === "1" && initial.payment.status === "paid") toast(T.pay.ok);
    else toast(T.pay.failed, { tone: "bad" });
    window.history.replaceState(null, "", window.location.pathname);
  }, [paid, initial.payment.status, toast, T]);

  /* minutes left */
  const eta = useMemo(() => {
    if (done || cancelled) return null;
    if (moving && typeof v.delivery?.etaMin === "number") return { min: v.delivery.etaMin, at: v.promisedAt };
    if (v.promisedAt) return { min: Math.ceil((Date.parse(v.promisedAt) - now) / 60000), at: v.promisedAt };
    return null;
  }, [done, cancelled, moving, v.delivery?.etaMin, v.promisedAt, now]);

  const steps = [T.steps.accepted, T.steps.kitchen, v.type === "pickup" ? T.steps.pickupReady : T.steps.way, v.type === "pickup" ? T.steps.pickedUp : T.steps.delivered];
  const firstName = v.customer.name.split(/\s+/)[0];

  /* map */
  const dest = v.address && typeof v.address.lat === "number" && typeof v.address.lng === "number" ? { lat: v.address.lat, lng: v.address.lng } : null;
  const car = moving && v.delivery && typeof v.delivery.lat === "number" && typeof v.delivery.lng === "number" ? { lat: v.delivery.lat, lng: v.delivery.lng, heading: v.delivery.heading } : null;
  const fullRoute = v.delivery?.route;
  const ahead: Route | null = useMemo(() => {
    if (!car || !dest) return null;
    return fullRoute && fullRoute.length > 1 ? remainingRoute(fullRoute, car) : [[car.lat, car.lng], [dest.lat, dest.lng]];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [car?.lat, car?.lng, dest?.lat, dest?.lng, fullRoute?.length]);
  const staleMin = moving && v.delivery?.updatedAt ? Math.floor((now - Date.parse(v.delivery.updatedAt)) / 60000) : 0;
  const showMap = moving && car && dest;

  /* payment line */
  const amount = money(v.total);
  const unpaidOnline = v.payment.method === "online" && v.payment.status === "unpaid";
  const payText = (() => {
    if (v.payment.method === "online") return v.payment.status === "paid" ? fill(v.payment.demo ? T.pay.demo : T.pay.online, { amount }) : T.pay.unpaid;
    if (v.payment.status === "paid") return fill(T.pay.paid, { amount });
    const pickup = v.type === "pickup";
    return fill(v.payment.method === "cash" ? (pickup ? T.pay.cashPickup : T.pay.cashDelivery) : pickup ? T.pay.cardPickup : T.pay.cardDelivery, { amount });
  })();
  const [paying, setPaying] = useState(false);
  const payNow = async () => {
    setPaying(true);
    try {
      const r = await api<{ url?: string; paid?: boolean }>("/api/orders/pay", { token });
      if (r.url) {
        window.location.href = r.url;
        return;
      }
      await refresh();
      if (r.paid) toast(T.pay.ok);
    } catch {
      toast(T.pay.failed, { tone: "bad" });
    }
    setPaying(false);
  };

  const status = T.status[phase];

  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
      {/* ───────── live part: colour, headline, rail, minutes, map ───────── */}
      <section data-theme={theme} className="relative overflow-hidden bg-bg text-fg transition-colors duration-700 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">
        <div className="mx-auto flex min-h-[72dvh] w-full max-w-2xl flex-col px-5 pb-8 pt-[calc(1rem+env(safe-area-inset-top))] sm:px-8 lg:min-h-full lg:px-12 lg:py-10">
          <header className="flex items-center justify-between gap-3">
            <Link href={`/${locale}`} aria-label="Zamkowa" className="shrink-0">
              <Logo tone="mono" className="h-9 w-auto" />
            </Link>
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
              {v.demo && <span className="chip">{d.common.demo}</span>}
              <span className="chip tnum" title={fill(T.order, { code: v.code })}>
                {v.code}
              </span>
              {!done && !cancelled && (
                <span className="chip chip-accent">
                  <span className="dot dot-live" /> {T.live}
                </span>
              )}
            </div>
          </header>

          <motion.div layout="position" className="mt-8 lg:mt-12">
            <p className="eyebrow text-muted">{fill(T.hello, { name: firstName })}</p>
            <div className="relative mt-3">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.h1 key={phase} className="display t-2" initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -22 }} transition={{ duration: 0.55, ease: soft }}>
                  {status.title}
                </motion.h1>
              </AnimatePresence>
            </div>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p key={phase} className="lead mt-4 max-w-xl text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, delay: 0.1 }}>
                {status.text}
              </motion.p>
            </AnimatePresence>
          </motion.div>

          {/* progress rail */}
          {!cancelled && (
            <motion.ol layout="position" className="relative mt-8 grid grid-cols-4" aria-label={status.title}>
              <span className="absolute left-[12.5%] right-[12.5%] top-[13px] h-[3px] rounded-full bg-fg/15" aria-hidden="true">
                <motion.span className="absolute inset-0 origin-left rounded-full bg-accent" initial={false} animate={{ scaleX: Math.max(0, step) / 3 }} transition={{ type: "spring", stiffness: 90, damping: 20 }} />
              </span>
              {steps.map((label, i) => {
                const reached = i <= step;
                const current = i === step && !done;
                const next = i === step + 1 && !done;
                return (
                  <li key={label} className="relative flex flex-col items-center gap-2 text-center" aria-current={current ? "step" : undefined}>
                    <span className={`relative grid size-7 place-items-center rounded-full transition-colors duration-500 ${reached ? "bg-accent text-on-accent" : "bg-bg text-muted shadow-[inset_0_0_0_2px_var(--line)]"}`}>
                      {current && <motion.span layoutId="rail-pulse" className="absolute -inset-1.5 rounded-full border-2 border-accent" transition={{ type: "spring", stiffness: 300, damping: 26 }} />}
                      {next && <span className="absolute inset-0 animate-ping rounded-full bg-accent/40" />}
                      {reached ? <Icon name="check" size={15} strokeWidth={2.8} /> : <span className="size-1.5 rounded-full bg-current" />}
                    </span>
                    <span className={`text-[0.78rem] font-semibold leading-tight ${reached ? "" : "text-muted"}`}>{label}</span>
                  </li>
                );
              })}
            </motion.ol>
          )}

          {/* minutes */}
          <motion.div layout="position" className="mt-8">
            {eta ? (
              <div>
                <p className="eyebrow text-muted">{v.type === "pickup" ? T.eta.pickup : T.eta.delivery}</p>
                <div className="display tnum mt-1 flex items-baseline gap-3 text-[clamp(4.2rem,24vw,8.5rem)] leading-[0.9]">
                  {eta.min > 0 ? (
                    <>
                      <span className="text-[0.3em] tracking-normal text-muted">{T.eta.about}</span>
                      <span className="relative inline-flex overflow-hidden">
                        <AnimatePresence mode="popLayout" initial={false}>
                          <motion.span key={eta.min} initial={{ y: "70%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-70%", opacity: 0 }} transition={{ duration: 0.45, ease: soft }}>
                            {eta.min}
                          </motion.span>
                        </AnimatePresence>
                      </span>
                      <span className="text-[0.3em] tracking-normal">{T.eta.min}</span>
                    </>
                  ) : (
                    <span className="text-[0.5em] leading-none">{moving ? T.eta.atDoor : T.eta.soon}</span>
                  )}
                </div>
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                  {eta.at && eta.min > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="clock" size={18} /> {fill(T.eta.at, { time: clock(eta.at) })}
                    </span>
                  )}
                  {moving && typeof v.delivery?.distanceM === "number" && v.delivery.distanceM > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <Icon name="navigation" size={16} /> {v.delivery.distanceM >= 950 ? fill(T.eta.left, { km: km(v.delivery.distanceM, locale) }) : fill(T.eta.leftM, { m: Math.round(v.delivery.distanceM / 10) * 10 })}
                    </span>
                  )}
                </p>
                {!moving && eta.min < -8 && <p className="mt-2 text-muted">{T.eta.late}</p>}
              </div>
            ) : !done && !cancelled && v.estimateMin ? (
              <div>
                <p className="eyebrow text-muted">{v.type === "pickup" ? T.eta.pickup : T.eta.delivery}</p>
                <p className="display t-3 mt-2">{fill(T.eta.usual, { min: v.estimateMin })}</p>
              </div>
            ) : null}
          </motion.div>

          {/* map while the driver is on the way; the knight keeps you company otherwise */}
          <AnimatePresence mode="popLayout" initial={false}>
            {showMap ? (
              <motion.div key="map" layout className="relative mt-7 h-[46dvh] min-h-[300px] overflow-hidden rounded-[var(--r-lg)] shadow-[0_30px_60px_-30px_rgb(0_0_0/0.6)] lg:h-auto lg:min-h-[340px] lg:flex-1" initial={{ opacity: 0, scale: 0.94, y: 30 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ type: "spring", stiffness: 160, damping: 22 }}>
                <LiveMap center={car} restaurant={v.restaurant} customer={dest} driver={car} route={ahead} trail={fullRoute && fullRoute.length > 1 ? fullRoute : null} fitTo={["driver", "customer"]} pad={{ bottom: 84 }} follow glideMs={4200} labels={{ customer: T.map.you, driver: v.driver?.name ?? T.map.driver, restaurant: v.restaurant.name }} />
                <div data-theme="paper" className="glass absolute inset-x-3 bottom-3 z-[500] flex items-center gap-3 rounded-[1.4rem] p-2.5 pl-3 text-fg">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-saffron text-ink">
                    <Icon name="scooter" size={22} />
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="text-xs font-semibold text-muted">{T.driver.label}</p>
                    <p className="truncate font-semibold">
                      {v.driver?.name ?? T.map.driver}
                      {v.driver?.vehicle ? <span className="font-normal text-muted"> · {v.driver.vehicle}</span> : null}
                    </p>
                    {staleMin >= 2 && <p className="truncate text-xs text-muted">{fill(T.driver.stale, { min: staleMin })}</p>}
                  </div>
                  {v.driver?.phone && (
                    <a href={telHref(v.driver.phone)} className="btn btn-sm shrink-0">
                      <Icon name="phone" size={17} /> {T.driver.call}
                    </a>
                  )}
                </div>
              </motion.div>
            ) : (
              <motion.div key="mascot" layout className="mt-6 flex flex-1 items-end justify-center" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.5, ease: soft }}>
                <div className="relative w-44 sm:w-52">
                  {(phase === "preparing" || phase === "accepted") && <Steam />}
                  <Mascot mood={mood} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {done && (
            <motion.div className="mt-7 grid gap-2.5 sm:grid-cols-2" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.5, ease: soft }}>
              <p className="lead sm:col-span-2">{T.done.text}</p>
              <Link href={`/${locale}/opinie?z=${encodeURIComponent(v.code)}`} className="btn btn-lg btn-block">
                <Icon name="star" size={20} /> {T.done.rate}
              </Link>
              <Link href="/t/zespol" className="btn btn-lg btn-ghost btn-block">
                <Icon name="heart" size={20} /> {T.done.tip}
              </Link>
            </motion.div>
          )}
          {cancelled && (
            <a href={telHref(v.restaurant.phone)} className="btn btn-lg btn-block mt-7">
              <Icon name="phone" size={20} /> {T.call}
            </a>
          )}

          {!done && !cancelled && (
            <p className="mt-6 flex items-start gap-2 text-sm text-muted">
              <Icon name="info" size={18} className="mt-0.5 shrink-0" /> {T.notice}
            </p>
          )}
          {error && (
            <p className="mt-3 flex items-center gap-2 text-sm font-semibold" role="status">
              <Icon name="alert" size={18} /> {T.offline}
            </p>
          )}
        </div>
      </section>

      {/* ───────── the order itself ───────── */}
      <section data-theme="paper" className="bg-bg text-fg">
        <div className="mx-auto w-full max-w-2xl px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-8 sm:px-8 lg:px-10 lg:py-12">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="display t-3">{T.summary.title}</h2>
            <span className="text-sm text-muted">{fill(T.summary.placed, { time: clock(v.createdAt) })}</span>
          </div>

          <ul className="mt-5">
            {v.lines.map((l, i) => (
              <li key={i} className="flex items-start gap-3 border-b border-line py-3">
                <span className="tnum grid size-8 shrink-0 place-items-center rounded-full bg-fg/8 text-sm font-bold">{l.qty}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{l.name}</p>
                  {l.note && <p className="text-sm text-muted">{l.note}</p>}
                </div>
                <span className="tnum shrink-0 font-semibold">{money(l.unitPrice * l.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1.5 text-muted">
            {v.packagingFee > 0 && <Line label={T.summary.packaging} value={money(v.packagingFee)} />}
            {v.type === "delivery" && <Line label={T.summary.delivery} value={v.deliveryFee > 0 ? money(v.deliveryFee) : T.summary.deliveryFree} />}
            {v.tip > 0 && <Line label={T.summary.tip} value={money(v.tip)} />}
          </dl>
          <div className="mt-3 flex items-baseline justify-between border-t border-line pt-4">
            <span className="font-semibold">{T.summary.total}</span>
            <span className="display tnum text-4xl">{amount}</span>
          </div>

          <div className={`mt-5 flex items-start gap-3 rounded-[var(--r-md)] p-4 ${unpaidOnline && !cancelled ? "bg-warn/15" : "bg-fg/6"}`}>
            <Icon name={v.payment.method === "cash" ? "cash" : "card"} size={22} className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-snug">{payText}</p>
              {unpaidOnline && !cancelled && (
                <button type="button" onClick={payNow} disabled={paying} className="btn btn-sm mt-3">
                  {paying ? <Dots /> : fill(T.pay.payNow, { amount })}
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 flex items-start gap-3 rounded-[var(--r-md)] bg-fg/6 p-4">
            <Icon name={v.type === "pickup" ? "bag" : "pin"} size={22} className="mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-muted">{v.type === "pickup" ? T.summary.pickupAt : T.summary.address}</p>
              <p className="font-semibold leading-snug">{v.type === "pickup" ? `${v.restaurant.name}, ${v.restaurant.street}, ${v.restaurant.city}` : `${v.address?.street ?? ""}, ${v.address?.city ?? ""}`}</p>
              {v.address?.note && <p className="text-sm text-muted">{v.address.note}</p>}
              {v.when !== "asap" && <p className="mt-1 text-sm font-semibold">{fill(T.eta.scheduled, { time: clock(v.when) })}</p>}
            </div>
          </div>
          {v.note && (
            <div className="mt-3 flex items-start gap-3 rounded-[var(--r-md)] bg-fg/6 p-4">
              <Icon name="chat" size={22} className="mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-muted">{T.summary.note}</p>
                <p className="leading-snug">{v.note}</p>
              </div>
            </div>
          )}

          {!cancelled && (
            <a href={telHref(v.restaurant.phone)} className="btn btn-ghost btn-block mt-5">
              <Icon name="phone" size={19} /> {T.call}
            </a>
          )}
          {(done || cancelled) && (
            <Link href={`/${locale}/zamow`} className="btn btn-soft btn-block mt-2.5">
              <Icon name="refresh" size={19} /> {T.again}
            </Link>
          )}

          <h3 className="eyebrow mt-9 text-muted">{T.history}</h3>
          <ol className="mt-3">
            {v.history.map((h, i) => (
              <li key={`${h.status}-${h.at}`} className="relative flex items-center gap-3 pb-3.5 last:pb-0">
                {i < v.history.length - 1 && <span className="absolute bottom-0 left-[5px] top-4 w-px bg-line" aria-hidden="true" />}
                <span className={`relative size-[11px] shrink-0 rounded-full ${i === v.history.length - 1 ? "bg-accent" : "bg-fg/25"}`} />
                <span className={`flex-1 ${i === v.history.length - 1 ? "font-semibold" : "text-muted"}`}>{T.historyLabels[h.status]}</span>
                <span className="tnum text-sm text-muted">{clock(h.at)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </main>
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

/** Three wisps of steam over the knight's pizza while the kitchen works. */
function Steam() {
  return (
    <svg viewBox="0 0 60 40" className="absolute left-[4%] top-[26%] w-[27%] text-fg/45" aria-hidden="true">
      {[12, 30, 48].map((x, i) => (
        <motion.path key={x} d={`M${x} 38 C ${x - 7} 28, ${x + 7} 20, ${x} 8`} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: [0, 1, 1], opacity: [0, 0.9, 0], y: [6, 0, -8] }} transition={{ duration: 2.6, repeat: Infinity, delay: i * 0.45, ease: "easeInOut" }} />
      ))}
    </svg>
  );
}
