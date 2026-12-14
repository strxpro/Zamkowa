"use client";
/**
 * The driver's phone app: own courses, courses to take, one big START, live GPS to the server
 * every 4 s (or a simulated drive along the route for trying it at a desk), "Dostarczone".
 * Polls /api/driver/<token> every 5 s.
 */
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { LiveMap } from "@/components/map";
import { isStraight, pointAlong, project, remainingRoute, routeLength, type LatLng, type Route } from "@/components/map/geometry";
import { fill, km } from "@/components/order/text";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import type { DriverOrder, DriverView } from "@/lib/orders";
import { api, useLive } from "@/lib/use-live";
import { clock, telHref } from "@/lib/util";

type Fix = LatLng & { heading?: number; speed?: number; accuracy?: number; sim?: boolean };
type Gps = "idle" | "waiting" | "ok" | "denied" | "unavailable" | "lost";

/** metres per second of the simulated car (≈ 36 km/h) */
const SIM_SPEED = 10;
const POST_EVERY = 4000;
const SIM_KEY = "zk_driver_sim";

const hasPin = (o: DriverOrder): o is DriverOrder & { address: { lat: number; lng: number; street: string; city: string } } => typeof o.address?.lat === "number" && typeof o.address?.lng === "number";
const navUrl = (o: DriverOrder) => `https://www.google.com/maps/dir/?api=1&destination=${hasPin(o) ? `${o.address.lat},${o.address.lng}` : encodeURIComponent(`${o.address?.street ?? ""}, ${o.address?.city ?? ""}`)}&travelmode=driving`;
const routeKeyOf = (r?: Route | null) => (r && r.length ? `${r.length}:${r[0].join(",")}:${r[r.length - 1].join(",")}` : "");

export function DriverApp({ token, initial }: { token: string; initial: DriverView }) {
  const { d, money, locale } = useI18n();
  const T = d.driver;
  const toast = useToast();
  const base = `/api/driver/${token}`;
  const { data, error, setData, refresh } = useLive<DriverView>(base, 5000, initial);
  const view = data ?? initial;

  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sim, setSim] = useState(false);
  const [gps, setGps] = useState<Gps>("idle");
  const [fix, setFix] = useState<Fix | null>(null);
  const [confirmPay, setConfirmPay] = useState<DriverOrder | null>(null);
  const [gpsTry, setGpsTry] = useState(0);

  useEffect(() => {
    setSim(localStorage.getItem(SIM_KEY) === "1");
  }, []);
  const toggleSim = (on: boolean) => {
    setSim(on);
    localStorage.setItem(SIM_KEY, on ? "1" : "0");
  };

  const active = useMemo(() => view.mine.filter((o) => o.status === "on_the_way"), [view.mine]);
  const running = active.length > 0;
  const open = openId ? (view.mine.find((o) => o.id === openId) ?? view.pool.find((o) => o.id === openId)) : undefined;
  // the delivery the simulation drives: the opened one if it is on the way, otherwise the first
  const lead = active.find((o) => o.id === openId) ?? active[0];
  const leadRef = useRef(lead);
  useEffect(() => {
    leadRef.current = lead;
  });

  /* ── sending positions ── */
  const lastPost = useRef(0);
  const post = useCallback(
    async (p: Fix, force = false) => {
      if (!force && Date.now() - lastPost.current < POST_EVERY) return;
      lastPost.current = Date.now();
      try {
        const r = await api<{ orders: { id: string; etaMin: number; distanceM: number }[] }>(`${base}/position`, { lat: p.lat, lng: p.lng, heading: typeof p.heading === "number" && Number.isFinite(p.heading) ? ((p.heading % 360) + 360) % 360 : undefined, speed: typeof p.speed === "number" && Number.isFinite(p.speed) ? Math.min(79, Math.max(0, p.speed)) : undefined });
        setData((prev) => (prev ? { ...prev, mine: prev.mine.map((o) => {
          const u = r.orders.find((x) => x.id === o.id);
          return u ? { ...o, delivery: { ...o.delivery, lat: p.lat, lng: p.lng, etaMin: u.etaMin, distanceM: u.distanceM } } : o;
        }) } : prev));
      } catch {
        // offline for a moment: the next fix goes out as soon as the network is back
      }
    },
    [base, setData],
  );

  /* ── real GPS while a delivery runs ── */
  useEffect(() => {
    if (!running || sim) return;
    if (!("geolocation" in navigator)) {
      setGps("unavailable");
      return;
    }
    setGps((g) => (g === "ok" ? g : "waiting"));
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const p: Fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, heading: pos.coords.heading ?? undefined, speed: pos.coords.speed ?? undefined, accuracy: pos.coords.accuracy };
        setGps("ok");
        setFix(p);
        void post(p);
      },
      (err) => setGps(err.code === err.PERMISSION_DENIED ? "denied" : "lost"),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [running, sim, post, gpsTry]);

  /* ── DEMO: the car drives the route by itself ── */
  const leadRouteKey = routeKeyOf(lead?.delivery?.route);
  useEffect(() => {
    if (!running || !sim) return;
    const o = leadRef.current;
    const route = o?.delivery?.route;
    if (!o || !route || route.length < 2) return;
    const total = routeLength(route);
    const from = typeof o.delivery?.lat === "number" && typeof o.delivery?.lng === "number" ? { lat: o.delivery.lat, lng: o.delivery.lng } : { lat: route[0][0], lng: route[0][1] };
    let along = Math.max(0, total - project(route, from).leftM);
    const tick = () => {
      along = Math.min(total, along + SIM_SPEED);
      const p = pointAlong(route, along);
      const next: Fix = { lat: p.lat, lng: p.lng, heading: p.heading, speed: p.done ? 0 : SIM_SPEED, accuracy: 5, sim: true };
      setFix(next);
      void post(next);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
    // restarts only when another delivery (or another route) takes the lead
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, sim, lead?.id, leadRouteKey, post]);

  useEffect(() => {
    if (!running) {
      setFix(null);
      setGps("idle");
    }
  }, [running]);

  /* ── keep the screen on during a delivery ── */
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!running || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = async () => {
      try {
        lock = await navigator.wakeLock.request("screen");
        if (gone) void lock.release();
        else setAwake(true);
      } catch {
        setAwake(false);
      }
    };
    const back = () => document.visibilityState === "visible" && void take();
    void take();
    document.addEventListener("visibilitychange", back);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", back);
      void lock?.release().catch(() => {});
      setAwake(false);
    };
  }, [running]);

  /* ── actions ── */
  const act = async (name: "take" | "release" | "start" | "delivered", orderId: string, extra: Record<string, unknown> = {}) => {
    setBusy(`${name}:${orderId}`);
    try {
      const next = await api<DriverView>(`${base}/${name}`, { orderId, ...extra });
      setData(next);
      return true;
    } catch (e) {
      toast((e as Error).message || T.error, { tone: "bad" });
      void refresh();
      return false;
    } finally {
      setBusy(null);
    }
  };

  const start = async (o: DriverOrder) => {
    setBusy(`start:${o.id}`);
    let pos: LatLng | undefined;
    if (!sim && "geolocation" in navigator) {
      // asking here (inside the tap) is what brings up the phone's permission prompt
      pos = await new Promise<LatLng | undefined>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
          (err) => {
            if (err.code === err.PERMISSION_DENIED) setGps("denied");
            resolve(undefined);
          },
          { enableHighAccuracy: true, maximumAge: 10000, timeout: 6000 },
        );
      });
    }
    lastPost.current = 0;
    await act("start", o.id, pos ?? {});
  };

  const deliver = async (o: DriverOrder, cashCollected: boolean) => {
    const ok = await act("delivered", o.id, { cashCollected });
    setConfirmPay(null);
    if (ok) {
      toast(T.doneToast);
      setOpenId(null);
    }
  };

  const status = (o: DriverOrder) => T.status[o.status as keyof typeof T.status] ?? o.status;
  const collect = (o: DriverOrder) => (o.toCollect <= 0 ? T.collect.paid : fill(o.payment.method === "cash" ? T.collect.cash : T.collect.card, { amount: money(o.toCollect) }));
  const etaLine = (o: DriverOrder) => (typeof o.delivery?.etaMin === "number" && typeof o.delivery?.distanceM === "number" ? fill(T.eta, { min: o.delivery.etaMin, km: km(o.delivery.distanceM, locale) }) : null);

  return (
    <div data-theme="ink" className="min-h-dvh select-none bg-bg text-fg">
      {/* a simulated drive must never be mistaken for the real thing */}
      <AnimatePresence>
        {running && sim && (
          <motion.div initial={{ y: -40 }} animate={{ y: 0 }} exit={{ y: -40 }} className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-saffron px-4 pb-1.5 pt-[calc(0.375rem+env(safe-area-inset-top))] text-center text-xs font-bold uppercase tracking-wider text-ink">
            <Icon name="alert" size={15} /> {T.sim.on}
          </motion.div>
        )}
      </AnimatePresence>

      <div className={`mx-auto w-full max-w-xl px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] ${running && sim ? "pt-[calc(2.9rem+env(safe-area-inset-top))]" : "pt-[calc(1rem+env(safe-area-inset-top))]"}`}>
        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.div key={`o-${open.id}`} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
              <Detail
                o={open}
                view={view}
                mineHere={view.mine.some((m) => m.id === open.id)}
                fix={fix}
                gps={gps}
                sim={sim}
                awake={awake}
                busy={busy}
                onBack={() => setOpenId(null)}
                onSim={toggleSim}
                onTake={() => act("take", open.id)}
                onRelease={async () => (await act("release", open.id)) && setOpenId(null)}
                onStart={() => start(open)}
                onDelivered={() => (open.toCollect > 0 ? setConfirmPay(open) : deliver(open, false))}
                onRetryGps={() => {
                  setGps("waiting");
                  setGpsTry((n) => n + 1);
                }}
                collect={collect(open)}
                statusLabel={status(open)}
                etaLine={etaLine(open)}
              />
            </motion.div>
          ) : (
            <motion.div key="list" initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
              <header className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="eyebrow text-muted">{view.restaurant.name}</p>
                  <h1 className="display mt-1 truncate text-5xl">{fill(T.hello, { name: view.me.name })}</h1>
                </div>
                <a href={telHref(view.restaurant.phone)} className="btn btn-soft btn-sm shrink-0" aria-label={T.restaurant}>
                  <Icon name="phone" size={17} /> {T.restaurant}
                </a>
              </header>

              {error && (
                <p className="mt-4 flex items-center gap-2 rounded-2xl bg-bad/25 px-4 py-3 text-sm font-semibold" role="status">
                  <Icon name="alert" size={18} /> {T.offline}
                </p>
              )}

              <h2 className="eyebrow mt-7 flex items-center gap-2 text-muted">
                {T.mine} <span className="tnum rounded-full bg-fg/12 px-2 py-0.5 text-fg">{view.mine.length}</span>
              </h2>
              <div className="mt-3 flex flex-col gap-3">
                {view.mine.length === 0 && <p className="rounded-[var(--r-md)] border-2 border-dashed border-line px-5 py-7 text-center text-muted">{T.mineEmpty}</p>}
                {view.mine.map((o) => {
                  const on = o.status === "on_the_way";
                  return (
                    <motion.button layout key={o.id} type="button" onClick={() => setOpenId(o.id)} data-theme={on ? "saffron" : undefined} className={`w-full rounded-[var(--r-lg)] p-5 text-left transition active:scale-[0.985] ${on ? "bg-bg text-fg" : "bg-card"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="tnum text-lg font-bold">{o.code}</span>
                        <span className={`chip ${on ? "chip-accent" : o.status === "ready" ? "!bg-ok/25" : ""}`}>
                          {on && <span className="dot dot-live" />} {status(o)}
                        </span>
                      </div>
                      <p className="display mt-3 text-[2rem] leading-[1.02]">{o.address?.street ?? "—"}</p>
                      <p className="mt-1 text-muted">
                        {o.address?.city} · {o.customer.name}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                        <span className="inline-flex min-w-0 items-center gap-2 font-semibold leading-snug">
                          <Icon name={o.toCollect <= 0 ? "check" : o.payment.method === "cash" ? "cash" : "card"} size={20} className="shrink-0" />
                          <span>
                            {collect(o)}
                            {o.tip > 0 && <span className="text-muted"> · {fill(T.tip.short, { amount: money(o.tip) })}</span>}
                          </span>
                        </span>
                        <span className="tnum shrink-0 text-sm font-semibold text-muted">{on ? etaLine(o) : o.promisedAt ? fill(T.promised, { time: clock(o.promisedAt) }) : null}</span>
                      </div>
                    </motion.button>
                  );
                })}
              </div>

              <h2 className="eyebrow mt-8 flex items-center gap-2 text-muted">
                {T.pool} <span className="tnum rounded-full bg-fg/12 px-2 py-0.5 text-fg">{view.pool.length}</span>
              </h2>
              <div className="mt-3 flex flex-col gap-3">
                {view.pool.length === 0 && <p className="rounded-[var(--r-md)] border-2 border-dashed border-line px-5 py-6 text-center text-muted">{T.poolEmpty}</p>}
                {view.pool.map((o) => (
                  <motion.div layout key={o.id} className="rounded-[var(--r-lg)] bg-card p-5">
                    <button type="button" onClick={() => setOpenId(o.id)} className="block w-full text-left">
                      <div className="flex items-center justify-between gap-2">
                        <span className="tnum text-lg font-bold">{o.code}</span>
                        <span className={`chip ${o.status === "ready" ? "!bg-ok/25" : ""}`}>{status(o)}</span>
                      </div>
                      <p className="display mt-3 text-[1.7rem] leading-[1.04]">{o.address?.street ?? "—"}</p>
                      <p className="mt-1 text-muted">
                        {o.address?.city}
                        {typeof o.distanceM === "number" ? ` · ${km(o.distanceM, locale)} km` : ""}
                        {o.promisedAt ? ` · ${fill(T.promised, { time: clock(o.promisedAt) })}` : ""}
                      </p>
                      <p className="mt-2 font-semibold">
                        {collect(o)}
                        {o.tip > 0 && <span className="text-muted"> · {fill(T.tip.short, { amount: money(o.tip) })}</span>}
                      </p>
                    </button>
                    <button type="button" onClick={() => act("take", o.id)} disabled={busy !== null} className="btn btn-lg btn-block mt-4">
                      {busy === `take:${o.id}` ? <Dots /> : T.take}
                    </button>
                  </motion.div>
                ))}
              </div>

              <SimSwitch on={sim} onChange={toggleSim} label={T.sim.label} hint={T.sim.hint} className="mt-8" />

              <footer className="mt-6 grid grid-cols-2 gap-3 border-t border-line pt-5">
                <div>
                  <p className="eyebrow text-muted">
                    {T.today} · {T.todayDelivered}
                  </p>
                  <p className="display tnum mt-1 text-4xl">{view.today.delivered}</p>
                </div>
                <div>
                  <p className="eyebrow text-muted">
                    {T.today} · {T.todayCash}
                  </p>
                  <p className="display tnum mt-1 text-4xl">{money(view.today.cash)}</p>
                </div>
                {view.today.tips > 0 && (
                  <p className="col-span-2 font-semibold text-muted">
                    {T.today} · {T.todayTips}: <span className="tnum text-fg">{money(view.today.tips)}</span>
                  </p>
                )}
              </footer>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Sheet open={confirmPay !== null} onClose={() => setConfirmPay(null)} theme="paper" size="sm" title={confirmPay ? fill(confirmPay.payment.method === "cash" ? T.cashAsk : T.cardAsk, { amount: money(confirmPay.toCollect) }) : ""}>
        {confirmPay && (
          <div className="pt-2">
            <p className="lead text-muted">{confirmPay.payment.method === "cash" ? T.cashText : T.cardText}</p>
            <p className="display tnum mt-4 text-6xl">{money(confirmPay.toCollect)}</p>
            {confirmPay.tip > 0 && <p className="mt-2 font-semibold text-muted">{fill(T.tip.inside, { amount: money(confirmPay.tip) })}</p>}
            <button type="button" onClick={() => deliver(confirmPay, confirmPay.payment.method === "cash")} disabled={busy !== null} className="btn btn-lg btn-block mt-6 !min-h-[4.5rem]">
              {busy ? <Dots /> : confirmPay.payment.method === "cash" ? T.cashYes : T.cardYes}
            </button>
            <button type="button" onClick={() => setConfirmPay(null)} className="btn btn-ghost btn-block mt-2.5">
              {T.notYet}
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

/* ───────────────────────────── one delivery ───────────────────────────── */

function Detail({
  o,
  view,
  mineHere,
  fix,
  gps,
  sim,
  awake,
  busy,
  onBack,
  onSim,
  onTake,
  onRelease,
  onStart,
  onDelivered,
  onRetryGps,
  collect,
  statusLabel,
  etaLine,
}: {
  o: DriverOrder;
  view: DriverView;
  mineHere: boolean;
  fix: Fix | null;
  gps: Gps;
  sim: boolean;
  awake: boolean;
  busy: string | null;
  onBack: () => void;
  onSim: (on: boolean) => void;
  onTake: () => void;
  onRelease: () => void;
  onStart: () => void;
  onDelivered: () => void;
  onRetryGps: () => void;
  collect: string;
  statusLabel: string;
  etaLine: string | null;
}) {
  const { d, money } = useI18n();
  const T = d.driver;
  const on = o.status === "on_the_way";
  const pin = hasPin(o) ? { lat: o.address.lat, lng: o.address.lng } : null;

  // before START: ask our routing endpoint for a preview (a straight line when the service is down)
  const [preview, setPreview] = useState<{ route: Route; distanceM: number; durationMin: number; source: string } | null>(null);
  const stored = o.delivery?.route;
  useEffect(() => {
    if (!pin || (stored && stored.length > 1)) return;
    let alive = true;
    fetch(`/api/geo/route?from=${view.restaurant.lat},${view.restaurant.lng}&to=${pin.lat},${pin.lng}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => alive && r && Array.isArray(r.route) && setPreview(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.id, pin?.lat, pin?.lng, stored?.length]);

  const fullRoute = stored && stored.length > 1 ? stored : (preview?.route ?? null);
  const here: Fix | null = on ? (fix ?? (typeof o.delivery?.lat === "number" && typeof o.delivery?.lng === "number" ? { lat: o.delivery.lat, lng: o.delivery.lng, heading: o.delivery.heading } : null)) : null;
  const ahead = useMemo(() => (fullRoute && here ? remainingRoute(fullRoute, here) : fullRoute), [fullRoute, here]);
  const beforeStart = !on && preview ? fill(T.eta, { min: preview.durationMin, km: (preview.distanceM / 1000).toFixed(1).replace(".", ",") }) : null;
  const early = o.status === "accepted" || o.status === "preparing";

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onBack} className="btn btn-soft btn-sm">
          <Icon name="chevron" size={17} className="rotate-180" /> {T.back}
        </button>
        <div className="flex shrink-0 items-center gap-2">
          <span className="tnum whitespace-nowrap text-lg font-bold">{o.code}</span>
          <span className={`chip ${on ? "chip-accent" : o.status === "ready" ? "!bg-ok/25" : ""}`}>
            {on && <span className="dot dot-live" />} {statusLabel}
          </span>
        </div>
      </div>

      <h1 className="display mt-6 text-[clamp(2.6rem,12vw,3.6rem)] leading-[0.98]">{o.address?.street ?? "—"}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-xl text-muted">
        {o.address?.city}
        {o.demo && <span className="chip text-sm">{T.demo}</span>}
      </p>
      {on && !sim && (gps === "denied" || gps === "unavailable") && (
        <div className="mt-4 rounded-[var(--r-md)] bg-bad px-4 py-3.5 text-paper" role="alert">
          <p className="flex items-center gap-2 font-bold">
            <Icon name="alert" size={20} className="shrink-0" /> {gps === "denied" ? T.gps.deniedTitle : T.gps.unavailable}
          </p>
          {gps === "denied" && (
            <>
              <p className="mt-1 text-sm opacity-90">{T.gps.deniedText}</p>
              <button type="button" onClick={onRetryGps} className="mt-2.5 min-h-11 rounded-full bg-paper px-4 text-sm font-bold text-ink">
                {T.gps.retry}
              </button>
            </>
          )}
        </div>
      )}
      {o.address?.note && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-fg/8 px-4 py-3 text-lg">
          <Icon name="info" size={20} className="mt-1 shrink-0" />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">{T.addressNote}</span>
            {o.address.note}
          </span>
        </p>
      )}

      {/* what to take at the door */}
      <div data-theme={o.toCollect > 0 ? "saffron" : "forest"} className="mt-4 flex items-center gap-3 rounded-[var(--r-md)] bg-bg px-4 py-4 text-fg">
        <Icon name={o.toCollect <= 0 ? "check" : o.payment.method === "cash" ? "cash" : "card"} size={28} className="shrink-0" />
        <p className="text-xl font-bold leading-tight">
          {collect}
          {o.tip > 0 && <span className="mt-1 block text-base font-semibold opacity-80">{fill(o.toCollect > 0 ? T.tip.inside : T.tip.paid, { amount: money(o.tip) })}</span>}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <a href={telHref(o.customer.phone)} className="btn btn-lg btn-soft min-w-0">
          <Icon name="phone" size={20} /> <span className="truncate">{o.customer.name.split(/\s+/)[0]}</span>
        </a>
        <a href={navUrl(o)} target="_blank" rel="noreferrer" className="btn btn-lg btn-soft">
          <Icon name="navigation" size={20} /> {T.navigate}
        </a>
      </div>

      {/* map */}
      {pin ? (
        <div className="relative isolate mt-4 h-72 overflow-hidden rounded-[var(--r-lg)]">
          <LiveMap center={view.restaurant} restaurant={view.restaurant} customer={pin} driver={here} route={ahead} trail={on ? fullRoute : null} follow glideMs={1000} labels={{ restaurant: view.restaurant.name, customer: o.customer.name.split(/\s+/)[0] }} zoomControl />
          {(on ? etaLine && (o.delivery?.distanceM ?? 0) >= 30 : beforeStart) && (
            <span data-theme="paper" className="glass tnum absolute bottom-3 left-3 z-10 rounded-full px-3.5 py-2 text-sm font-bold text-fg">
              {on ? etaLine : beforeStart}
            </span>
          )}
        </div>
      ) : (
        <p className="mt-4 flex items-start gap-2 rounded-2xl bg-fg/8 px-4 py-3 text-muted">
          <Icon name="pin" size={20} className="mt-0.5 shrink-0" /> {T.noPin}
        </p>
      )}
      {pin && isStraight(fullRoute) && <p className="mt-2 text-sm text-muted">{T.straight}</p>}

      {/* what is in the bag */}
      <h2 className="eyebrow mt-7 text-muted">{T.items}</h2>
      <ul className="mt-2">
        {o.lines.map((l, i) => (
          <li key={i} className="flex items-start gap-3 border-b border-line py-3 text-lg">
            <span className="tnum grid size-9 shrink-0 place-items-center rounded-full bg-fg/12 font-bold">{l.qty}</span>
            <span className="min-w-0 flex-1 pt-1 font-semibold leading-snug">
              {l.name}
              {l.note && <span className="block text-base font-normal text-muted">{l.note}</span>}
            </span>
          </li>
        ))}
      </ul>
      {o.note && (
        <p className="mt-3 rounded-2xl bg-fg/8 px-4 py-3 text-lg">
          <span className="block text-xs font-semibold uppercase tracking-wider text-muted">{T.note}</span>
          {o.note}
        </p>
      )}

      {mineHere && on && <SimSwitch on={sim} onChange={onSim} label={T.sim.label} hint={T.sim.hint} className="mt-6" />}

      {/* the action */}
      <div className="sticky bottom-0 z-20 -mx-4 mt-8 bg-gradient-to-t from-bg from-70% to-transparent px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-8">
        {!mineHere ? (
          <button type="button" onClick={onTake} disabled={busy !== null} className="btn btn-block !min-h-20 !text-2xl">
            {busy?.startsWith("take") ? <Dots /> : T.take}
          </button>
        ) : on ? (
          <div className="flex flex-col gap-3">
            {!sim && <GpsLine gps={gps} fix={fix} awake={awake} />}
            <HoldButton label={T.delivered} hint={o.toCollect > 0 ? collect : T.hold} hold={o.toCollect <= 0} busy={busy?.startsWith("delivered") ?? false} onConfirm={onDelivered} />
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {early && (
              <p className="flex items-start gap-2 rounded-2xl bg-warn/25 px-4 py-3 text-sm font-semibold">
                <Icon name="alert" size={18} className="mt-0.5 shrink-0" /> {T.startEarly}
              </p>
            )}
            <SimSwitch on={sim} onChange={onSim} label={T.sim.label} hint={T.sim.hint} />
            <button type="button" onClick={onStart} disabled={busy !== null || o.status === "new"} className="btn btn-block !min-h-24 flex-col !gap-1.5 !rounded-[var(--r-xl)]">
              {busy?.startsWith("start") ? (
                <Dots />
              ) : (
                <>
                  <span className="inline-flex items-center gap-3 text-4xl font-bold tracking-wide">
                    <Icon name="play" size={32} strokeWidth={2.4} /> {T.start}
                  </span>
                  <span className="text-sm font-semibold opacity-85">{T.startHint}</span>
                </>
              )}
            </button>
            <button type="button" onClick={onRelease} disabled={busy !== null} className="btn btn-ghost btn-sm self-center">
              {busy?.startsWith("release") ? <Dots /> : T.release}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── small pieces ───────────────────────────── */

function SimSwitch({ on, onChange, label, hint, className = "" }: { on: boolean; onChange: (v: boolean) => void; label: string; hint: string; className?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`flex w-full items-center gap-4 rounded-[var(--r-md)] px-4 py-3.5 text-left transition-colors ${on ? "bg-saffron text-ink" : "bg-card"} ${className}`}>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{label}</span>
        <span className={`block text-sm ${on ? "opacity-80" : "text-muted"}`}>{hint}</span>
      </span>
      <span className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 ${on ? "bg-ink" : "bg-fg/20"}`}>
        <span className={`absolute left-1 top-1 size-6 rounded-full bg-paper shadow transition-transform duration-300 ${on ? "translate-x-6" : ""}`} />
      </span>
    </button>
  );
}

function GpsLine({ gps, fix, awake }: { gps: Gps; fix: Fix | null; awake: boolean }) {
  const { d } = useI18n();
  const T = d.driver;
  const off = gps === "denied" || gps === "unavailable";
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-sm font-semibold text-muted" role="status">
      <span className="inline-flex items-center gap-2">
        <span className={`dot ${gps === "ok" ? "dot-live text-ok" : off ? "text-bad" : "text-warn"}`} />
        {gps === "ok" ? fill(T.gps.ok, { m: Math.round(fix?.accuracy ?? 0) }) : gps === "denied" ? T.gps.deniedTitle : gps === "unavailable" ? T.gps.unavailable : gps === "lost" ? T.gps.lost : T.gps.waiting}
      </span>
      {awake && (
        <span className="inline-flex items-center gap-1.5">
          <Icon name="eye" size={15} /> {T.wake}
        </span>
      )}
    </p>
  );
}

/** Press and hold: a fill sweeps across in 0.9 s, then the action fires. Tap-only (`hold={false}`) opens the payment question instead. */
function HoldButton({ label, hint, hold, busy, onConfirm }: { label: string; hint: string; hold: boolean; busy: boolean; onConfirm: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    setHolding(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const begin = () => {
    if (!hold || busy) return;
    setHolding(true);
    timer.current = setTimeout(() => {
      stop();
      navigator.vibrate?.(60);
      onConfirm();
    }, 900);
  };
  return (
    <button
      type="button"
      disabled={busy}
      onPointerDown={begin}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      // tap when there is money to confirm first; keyboard "click" (detail 0) always works
      onClick={(e) => (!hold || e.detail === 0) && onConfirm()}
      className="relative flex min-h-24 w-full touch-none flex-col items-center justify-center gap-1 overflow-hidden rounded-[var(--r-xl)] bg-ok text-paper transition-transform active:scale-[0.985] disabled:opacity-60"
    >
      <span className="absolute inset-0 origin-left bg-paper/30" style={{ transform: `scaleX(${holding ? 1 : 0})`, transition: holding ? "transform 900ms linear" : "transform 180ms ease-out" }} aria-hidden="true" />
      {busy ? (
        <Dots />
      ) : (
        <>
          <span className="relative inline-flex items-center gap-3 text-3xl font-bold">
            <Icon name="check" size={30} strokeWidth={2.6} /> {label}
          </span>
          <span className="relative text-sm font-semibold opacity-90">{hint}</span>
        </>
      )}
    </button>
  );
}
