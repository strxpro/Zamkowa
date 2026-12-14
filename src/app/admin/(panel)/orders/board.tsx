"use client";
/**
 * The live orders board: four buckets (new / kitchen / on the way / finished today), one thumb-sized
 * main action per card, a detail sheet with history and the tracking link, and the two switches the
 * kitchen flips during service. Polls /api/orders/admin every 5 s.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import type { AdminBoard } from "@/lib/orders";
import type { Order, OrderStatus } from "@/lib/types";
import { useLive } from "@/lib/use-live";
import { clock, money, prettyPhone, telHref } from "@/lib/util";
import { Badge, Card, Empty, type Tone } from "../ui";
import { Toggle } from "../ui-client";
import { acceptOrder, cancelOrder, giveToDriver, moveOrder, setDelay, setOnlineOrders, setOrderEta, type Result } from "./actions";

type Bucket = "new" | "kitchen" | "road" | "done";
type Run = (key: string, fn: () => Promise<Result>) => Promise<boolean>;
type Driver = AdminBoard["drivers"][number];

const BUCKETS: { key: Bucket; label: string; empty: string }[] = [
  { key: "new", label: "Nowe", empty: "Cisza. Nowe zamówienie pojawi się tutaj samo." },
  { key: "kitchen", label: "W kuchni", empty: "Nic się teraz nie robi." },
  { key: "road", label: "W drodze", empty: "Żaden kierowca nie jest w trasie." },
  { key: "done", label: "Zakończone", empty: "Dziś jeszcze nic nie wyszło." },
];
const ETAS = [30, 45, 60, 90];
const DELAYS = [0, 15, 30, 45];

const statusText: Record<OrderStatus, string> = {
  new: "Nowe",
  accepted: "Przyjęte",
  preparing: "W kuchni",
  ready: "Gotowe",
  on_the_way: "W drodze",
  delivered: "Dostarczone",
  picked_up: "Odebrane",
  cancelled: "Anulowane",
};
const statusTone: Record<OrderStatus, Tone> = { new: "accent", accepted: "warn", preparing: "warn", ready: "ok", on_the_way: "info", delivered: "ok", picked_up: "ok", cancelled: "bad" };

const bucketOf = (o: Order): Bucket => (o.status === "new" ? "new" : o.status === "on_the_way" ? "road" : ["delivered", "picked_up", "cancelled"].includes(o.status) ? "done" : "kitchen");
const awaitsPayment = (o: Order) => o.payment.method === "online" && o.payment.status === "unpaid";
const minsBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 60000);
const ago = (min: number) => (min < 1 ? "przed chwilą" : min < 60 ? `${min} min temu` : `${Math.floor(min / 60)} h ${min % 60} min temu`);

function payment(o: Order): { text: string; tone: Tone } {
  const { method, status, provider } = o.payment;
  if (status === "refunded") return { text: "Płatność zwrócona", tone: "muted" };
  if (method === "online") return status === "paid" ? { text: provider === "demo" ? "Opłacone online (demo)" : "Opłacone online", tone: "ok" } : { text: "Czeka na płatność online", tone: "warn" };
  if (status === "paid") return { text: method === "cash" ? "Gotówka — pobrana" : "Karta — zapłacone", tone: "ok" };
  return method === "cash" ? { text: "Gotówka przy odbiorze", tone: "muted" } : { text: "Karta przy odbiorze", tone: "muted" };
}

const whoDid = (by: string | undefined, drivers: Driver[]) => {
  if (!by) return "";
  if (by.startsWith("driver:")) return `kierowca ${drivers.find((d) => d.id === by.slice(7))?.name ?? ""}`.trim();
  return ({ panel: "panel", telegram: "Telegram", pos: "kasa", guest: "gość", system: "automat" } as Record<string, string>)[by] ?? by;
};

export function OrdersBoard({ initial }: { initial: AdminBoard }) {
  const { data, error, refresh } = useLive<AdminBoard>("/api/orders/admin", 5000, initial);
  const board = data ?? initial;
  const toast = useToast();
  const [tab, setTab] = useState<Bucket>(() => (initial.orders.some((o) => o.status === "new") ? "new" : initial.orders.some((o) => bucketOf(o) === "kitchen") ? "kitchen" : initial.orders.some((o) => o.status === "on_the_way") ? "road" : "new"));
  const [busy, setBusy] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [sound, setSound] = useState(false);

  const run: Run = async (key, fn) => {
    setBusy(key);
    try {
      const r = await fn();
      if ("error" in r) toast(r.error, { tone: "bad" });
      else toast(r.ok);
      await refresh();
      return !("error" in r);
    } catch {
      toast("Nie udało się — sprawdź internet i spróbuj jeszcze raz.", { tone: "bad" });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const groups = useMemo(() => {
    const g: Record<Bucket, Order[]> = { new: [], kitchen: [], road: [], done: [] };
    for (const o of board.orders) g[bucketOf(o)].push(o);
    // what is ready goes first in the kitchen; the freshest finished order on top
    g.kitchen.sort((a, b) => Number(b.status === "ready") - Number(a.status === "ready") || (a.promisedAt ?? a.createdAt).localeCompare(b.promisedAt ?? b.createdAt));
    g.done.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return g;
  }, [board.orders]);

  /* a short chime when an order arrives (only after the owner switched the sound on: browsers need that tap) */
  const audio = useRef<AudioContext | null>(null);
  const known = useRef(new Set(initial.orders.filter((o) => o.status === "new" && !awaitsPayment(o)).map((o) => o.id)));
  useEffect(() => {
    // an order still being paid online does not count yet: it "arrives" when the payment lands
    const fresh = groups.new.filter((o) => !known.current.has(o.id) && !awaitsPayment(o));
    for (const o of fresh) known.current.add(o.id);
    if (!fresh.length) return;
    toast(`Nowe zamówienie ${fresh.map((o) => o.code).join(", ")}`, { icon: "bell", tone: "info" });
    const ctx = audio.current;
    if (!sound || !ctx) return;
    [0, 0.18].forEach((delay, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = i ? 1175 : 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.55);
    });
  }, [groups.new, sound, toast]);

  const toggleSound = () => {
    if (!sound && !audio.current) {
      const Ctx = window.AudioContext;
      if (Ctx) audio.current = new Ctx();
    }
    void audio.current?.resume();
    setSound((s) => !s);
  };

  /** For a <Toggle>: a toast on success, an Error (→ the switch rolls back) on failure. */
  const flip = (action: (on: boolean) => Promise<Result>) => async (on: boolean) => {
    const r = await action(on);
    if ("error" in r) throw new Error(r.error);
    toast(r.ok);
    await refresh();
  };

  const open = openId ? board.orders.find((o) => o.id === openId) : undefined;
  const picking = pickFor ? board.orders.find((o) => o.id === pickFor) : undefined;
  const online = board.delivery.enabled || board.pickup.enabled;

  return (
    <>
      {/* the two things the kitchen flips during service */}
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-4 sm:justify-start">
          <div className="min-w-0">
            <p className="font-semibold leading-tight">{board.delivery.paused ? "Zamówienia online wstrzymane" : "Przyjmujemy zamówienia online"}</p>
            <p className="mt-0.5 text-sm text-muted">{!online ? "Dostawa i odbiór są wyłączone w Ustawieniach." : board.delivery.paused ? "Goście widzą komunikat i nie mogą zamówić." : `Ostatnie zamówienie z dostawą do ${board.delivery.lastOrderTime}.`}</p>
          </div>
          <Toggle checked={!board.delivery.paused} onChange={flip(setOnlineOrders)} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-sm font-semibold text-muted">Kuchnia spóźniona o</span>
          <Segmented size="sm" value={String(board.delivery.delayMin)} onChange={(v) => run("delay", () => setDelay(Number(v)))} options={[...new Set([...DELAYS, board.delivery.delayMin])].sort((a, b) => a - b).map((m) => ({ value: String(m), label: m ? `${m} min` : "0" }))} />
        </div>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <Segmented className="lg:hidden" size="sm" value={tab} onChange={setTab} options={BUCKETS.map((b) => ({ value: b.key, label: <BucketLabel label={b.label} n={groups[b.key].length} hot={b.key === "new" && groups.new.length > 0} /> }))} />
        <p className="hidden items-center gap-2 text-sm text-muted lg:flex" role="status">
          <span className={`dot ${error ? "text-bad" : "dot-live text-ok"}`} /> {error ? "Brak połączenia — próbujemy dalej" : `Na żywo · ${clock(board.now)}`}
        </p>
        <button type="button" onClick={toggleSound} aria-pressed={sound} className={`btn btn-sm shrink-0 ${sound ? "" : "btn-soft"}`} title="Sygnał dźwiękowy przy nowym zamówieniu">
          <Icon name="bell" size={16} /> <span className="hidden sm:inline">{sound ? "Dźwięk włączony" : "Dźwięk"}</span>
        </button>
      </div>
      {error && (
        <p className="flex items-center gap-2 rounded-2xl bg-bad/12 px-4 py-3 text-sm font-semibold text-bad lg:hidden" role="status">
          <Icon name="alert" size={18} /> Brak połączenia — lista może być nieaktualna.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-4 lg:items-start">
        {BUCKETS.map((b) => (
          <section key={b.key} className={b.key === tab ? "" : "hidden lg:block"} aria-label={b.label}>
            <h2 className="mb-3 hidden items-center gap-2 lg:flex">
              <span className="display text-2xl">{b.label}</span>
              <span className={`tnum rounded-full px-2 py-0.5 text-sm font-bold ${b.key === "new" && groups.new.length ? "bg-accent text-on-accent" : "bg-fg/8 text-muted"}`}>{groups[b.key].length}</span>
              {b.key === "done" && <span className="text-sm text-muted">dziś</span>}
            </h2>
            <div className="flex flex-col gap-3">
              <AnimatePresence mode="popLayout" initial={false}>
                {groups[b.key].map((o) => (
                  <motion.div key={o.id} layout initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ type: "spring", stiffness: 380, damping: 32 }}>
                    <OrderCard o={o} board={board} busy={busy} run={run} onOpen={() => setOpenId(o.id)} onPick={() => setPickFor(o.id)} />
                  </motion.div>
                ))}
              </AnimatePresence>
              {groups[b.key].length === 0 && <Empty icon={b.key === "new" ? "bell" : b.key === "kitchen" ? "utensils" : b.key === "road" ? "scooter" : "check"} title={b.key === "new" ? "Brak nowych" : "Pusto"} text={b.empty} />}
            </div>
          </section>
        ))}
      </div>

      <DriverSheet order={picking} drivers={board.drivers} orders={board.orders} busy={busy} run={run} onClose={() => setPickFor(null)} />
      <DetailSheet o={open} board={board} busy={busy} run={run} onClose={() => setOpenId(null)}
        onPick={() => {
          // one sheet at a time: the details step aside for the driver list
          if (!open) return;
          setPickFor(open.id);
          setOpenId(null);
        }}
      />
    </>
  );
}

function BucketLabel({ label, n, hot }: { label: string; n: number; hot: boolean }) {
  return (
    <>
      {label}
      {n > 0 && <span className={`tnum grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold leading-none ${hot ? "bg-tomato text-paper" : "bg-fg/15"}`}>{n}</span>}
    </>
  );
}

/* ───────────────────────────── one card ───────────────────────────── */

function OrderCard({ o, board, busy, run, onOpen, onPick }: { o: Order; board: AdminBoard; busy: string | null; run: Run; onOpen: () => void; onPick: () => void }) {
  const pay = payment(o);
  const unpaid = awaitsPayment(o);
  const fresh = o.status === "new" && !unpaid;
  const done = bucketOf(o) === "done";
  const driver = board.drivers.find((d) => d.id === o.driverId);
  const age = minsBetween(o.createdAt, board.now);
  const late = o.promisedAt && !done ? minsBetween(o.promisedAt, board.now) : 0;
  const count = o.lines.reduce((n, l) => n + l.qty, 0);
  const b = (k: string) => busy === `${k}:${o.id}`;

  return (
    <article data-theme={fresh ? "wine" : undefined} className={`relative overflow-hidden rounded-[1.75rem] text-fg shadow-[0_1px_0_var(--line),0_18px_40px_-30px_rgb(26_19_23/0.35)] ${fresh ? "bg-bg" : "bg-card"} ${done ? "opacity-80" : ""}`}>
      {fresh && <span className="pointer-events-none absolute inset-0 rounded-[1.75rem] bg-paper/10 motion-safe:animate-pulse" aria-hidden="true" />}
      <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())} className="relative block w-full cursor-pointer p-4 pb-3 text-left" aria-label={`Zamówienie ${o.code} — szczegóły`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-2">
              {fresh && <span className="dot dot-live" />}
              <span className="display tnum text-[1.7rem] leading-none">{o.code}</span>
              {o.demo && <Badge>demo</Badge>}
            </p>
            <p className="mt-1.5 text-sm text-muted">
              {clock(o.createdAt)} · {done ? statusText[o.status].toLowerCase() : ago(age)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="tnum text-lg font-bold leading-none">{money(o.total)}</p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold">
              <Icon name={o.type === "delivery" ? "scooter" : "bag"} size={16} /> {o.type === "delivery" ? "Dostawa" : "Odbiór"}
            </p>
          </div>
        </div>

        {o.type === "delivery" && o.address && (
          <p className="mt-3 font-semibold leading-snug">
            {o.address.street}, <span className="font-normal text-muted">{o.address.city}</span>
          </p>
        )}
        <p className={`${o.type === "delivery" ? "mt-0.5" : "mt-3"} text-sm text-muted`}>
          {o.customer.name} · {prettyPhone(o.customer.phone)}
        </p>

        <ul className="mt-2.5 text-sm leading-snug">
          {o.lines.slice(0, 4).map((l, i) => (
            <li key={i} className="flex gap-1.5">
              <span className="tnum shrink-0 font-bold">{l.qty}×</span>
              <span className="min-w-0">
                {l.name}
                {l.note && <span className="text-muted"> — {l.note}</span>}
              </span>
            </li>
          ))}
          {o.lines.length > 4 && <li className="text-muted">+ jeszcze {o.lines.length - 4} · razem {count} szt.</li>}
        </ul>
        {o.note && (
          <p className="mt-2 flex items-start gap-1.5 text-sm font-semibold">
            <Icon name="chat" size={15} className="mt-0.5 shrink-0" /> {o.note}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Badge tone={fresh ? "muted" : pay.tone}>{pay.text}</Badge>
          {o.tip > 0 && <Badge tone={fresh ? "muted" : "info"}>napiwek {money(o.tip)}</Badge>}
          {!done && o.status !== "new" && <Badge tone={statusTone[o.status]}>{statusText[o.status]}</Badge>}
          {o.promisedAt && !done && <Badge tone={late > 0 ? "bad" : "muted"}>{late > 0 ? `spóźnione ${late} min` : `na ${clock(o.promisedAt)}`}</Badge>}
          {o.when !== "asap" && !o.promisedAt && <Badge tone="info">na godzinę {clock(o.when)}</Badge>}
          {driver && !done && <Badge tone="info">{driver.name}</Badge>}
          {o.status === "on_the_way" && typeof o.delivery?.etaMin === "number" && <Badge>{o.delivery.etaMin} min do celu</Badge>}
        </div>
      </div>

      {!done && (
        <div className="relative px-4 pb-4">
          {unpaid ? (
            <p className="rounded-2xl bg-fg/6 px-3.5 py-2.5 text-sm text-muted">Gość jeszcze płaci kartą. Zamówienie wskoczy tu samo, gdy płatność przejdzie.</p>
          ) : o.status === "new" ? (
            <>
              <p className="mb-2 text-sm font-semibold opacity-85">Przyjmij — za ile {o.type === "delivery" ? "będzie u gościa" : "będzie do odbioru"}?</p>
              <div className="grid grid-cols-4 gap-1.5">
                {ETAS.map((m) => (
                  <button key={m} type="button" disabled={busy !== null} onClick={() => run(`accept${m}:${o.id}`, () => acceptOrder(o.id, m))} className="grid min-h-14 place-items-center rounded-2xl bg-paper font-bold text-ink transition active:scale-95 disabled:opacity-60">
                    {b(`accept${m}`) ? (
                      <Dots />
                    ) : (
                      <span className="leading-none">
                        <span className="tnum block text-xl">{m}</span>
                        <span className="text-[11px] font-semibold uppercase tracking-wide opacity-70">min</span>
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </>
          ) : o.status === "accepted" ? (
            <Main onClick={() => run(`preparing:${o.id}`, () => moveOrder(o.id, "preparing"))} busy={b("preparing")} disabled={busy !== null} icon="fire">
              Robimy — w kuchni
            </Main>
          ) : o.status === "preparing" ? (
            <Main onClick={() => run(`ready:${o.id}`, () => moveOrder(o.id, "ready"))} busy={b("ready")} disabled={busy !== null} icon="check">
              Gotowe
            </Main>
          ) : o.status === "ready" && o.type === "pickup" ? (
            <Main onClick={() => run(`picked_up:${o.id}`, () => moveOrder(o.id, "picked_up"))} busy={b("picked_up")} disabled={busy !== null} icon="bag">
              Odebrane
            </Main>
          ) : o.status === "ready" ? (
            <Main onClick={onPick} disabled={busy !== null} icon="scooter">
              {driver ? `Czeka na: ${driver.name} · zmień` : "Wydaj kierowcy"}
            </Main>
          ) : (
            <TwoTap label="Dostarczone" confirm="Na pewno dostarczone?" busy={b("delivered")} disabled={busy !== null} onConfirm={() => run(`delivered:${o.id}`, () => moveOrder(o.id, "delivered"))} />
          )}
        </div>
      )}
    </article>
  );
}

function Main({ children, onClick, busy, disabled, icon }: { children: ReactNode; onClick: () => void; busy?: boolean; disabled?: boolean; icon: "fire" | "check" | "bag" | "scooter" }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="btn btn-block min-h-13">
      {busy ? (
        <Dots />
      ) : (
        <>
          <Icon name={icon} size={18} /> {children}
        </>
      )}
    </button>
  );
}

/** A button that asks once more before it acts (finishing or cancelling an order by mistake is costly). */
function TwoTap({ label, confirm, onConfirm, busy, disabled, danger, className = "btn btn-soft btn-block min-h-13" }: { label: ReactNode; confirm: string; onConfirm: () => void; busy?: boolean; disabled?: boolean; danger?: boolean; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      disabled={disabled}
      className={className}
      style={armed ? { ["--btn-bg" as string]: danger ? "var(--c-bad)" : "var(--c-ok)", ["--btn-fg" as string]: "var(--c-paper)" } : undefined}
      onClick={() => {
        if (!armed) return setArmed(true);
        setArmed(false);
        onConfirm();
      }}
    >
      {busy ? <Dots /> : armed ? confirm : label}
    </button>
  );
}

/* ───────────────────────────── choose a driver ───────────────────────────── */

function DriverSheet({ order, drivers, orders, busy, run, onClose }: { order?: Order; drivers: Driver[]; orders: Order[]; busy: string | null; run: Run; onClose: () => void }) {
  const [leftNow, setLeftNow] = useState(false);
  useEffect(() => setLeftNow(false), [order?.id]);
  const active = drivers.filter((d) => d.active);
  return (
    <Sheet open={Boolean(order)} onClose={onClose} title={order ? `Kto wiezie ${order.code}?` : ""} size="sm">
      {order && (
        <div className="flex flex-col gap-2.5">
          <p className="text-muted">
            {order.address?.street}, {order.address?.city}
          </p>
          {active.length === 0 && <Empty icon="scooter" title="Brak kierowców" text="Dodaj kierowcę w zakładce Kierowcy — dostanie swój link do aplikacji." />}
          {active.map((d) => {
            const load = orders.filter((x) => x.driverId === d.id && ["accepted", "preparing", "ready", "on_the_way"].includes(x.status) && x.id !== order.id);
            const onRoad = load.some((x) => x.status === "on_the_way");
            const mine = order.driverId === d.id;
            return (
              <button
                key={d.id}
                type="button"
                disabled={busy !== null}
                onClick={async () => (await run(`give:${order.id}`, () => giveToDriver(order.id, d.id, leftNow))) && onClose()}
                className={`flex min-h-16 items-center gap-3 rounded-2xl px-4 py-3 text-left transition active:scale-[0.985] ${mine ? "bg-accent text-on-accent" : "bg-fg/6"}`}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/10">
                  <Icon name="scooter" size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-bold leading-tight">{d.name}</span>
                  <span className={`block truncate text-sm ${mine ? "opacity-85" : "text-muted"}`}>{mine ? "ma to zamówienie" : onRoad ? `w trasie · ${load.length} ${load.length === 1 ? "kurs" : "kursy"}` : load.length ? `czeka z ${load.length} ${load.length === 1 ? "kursem" : "kursami"}` : "bez kursów"}</span>
                </span>
                <Icon name="chevron" size={18} className="shrink-0 opacity-60" />
              </button>
            );
          })}
          {active.length > 0 && (
            <div className="mt-1 flex items-center justify-between gap-4 rounded-2xl border border-line px-4 py-3">
              <div className="min-w-0">
                <p className="font-semibold leading-tight">Kurs już wyjechał</p>
                <p className="text-sm text-muted">Od razu oznacz „w drodze” — dla kierowcy bez aplikacji. Gość nie zobaczy wtedy pozycji na mapie.</p>
              </div>
              <Toggle checked={leftNow} onChange={setLeftNow} />
            </div>
          )}
          {order.driverId && (
            <button type="button" disabled={busy !== null} onClick={async () => (await run(`give:${order.id}`, () => giveToDriver(order.id, null))) && onClose()} className="btn btn-ghost btn-block">
              Zabierz kierowcy — niech weźmie pierwszy wolny
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

/* ───────────────────────────── details ───────────────────────────── */

function DetailSheet({ o, board, busy, run, onClose, onPick }: { o?: Order; board: AdminBoard; busy: string | null; run: Run; onClose: () => void; onPick: () => void }) {
  const toast = useToast();
  // keep the last order on screen while the sheet slides away
  const [last, setLast] = useState(o);
  if (o && o !== last) setLast(o);
  const shown = o ?? last;
  const [link, setLink] = useState("");
  useEffect(() => {
    if (shown) setLink(`${window.location.origin}/track/${shown.token}`);
  }, [shown]);

  if (!shown) return null;
  const pay = payment(shown);
  const done = bucketOf(shown) === "done";
  const driver = board.drivers.find((d) => d.id === shown.driverId);
  const left = shown.promisedAt ? Math.max(0, minsBetween(board.now, shown.promisedAt)) : 0;
  const b = (k: string) => busy === `${k}:${shown.id}`;
  const canDrive = shown.type === "delivery" && ["accepted", "preparing", "ready"].includes(shown.status);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast("Link skopiowany");
    } catch {
      toast("Nie udało się skopiować — przytrzymaj link palcem.", { tone: "bad" });
    }
  };

  return (
    <Sheet
      open={Boolean(o)}
      onClose={onClose}
      size="md"
      title={
        <span className="flex flex-wrap items-center gap-2.5">
          <span className="tnum">{shown.code}</span>
          <Badge tone={statusTone[shown.status]}>{statusText[shown.status]}</Badge>
          {shown.demo && <Badge>demo</Badge>}
        </span>
      }
    >
      <div className="flex flex-col gap-5">
        {/* who and where */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xl font-bold leading-tight">{shown.customer.name}</p>
            {shown.type === "delivery" && shown.address ? (
              <p className="mt-1 leading-snug">
                {shown.address.street}, {shown.address.city}
                {shown.address.note && <span className="block text-sm text-muted">{shown.address.note}</span>}
              </p>
            ) : (
              <p className="mt-1 text-muted">Odbiór osobisty w restauracji</p>
            )}
            <p className="mt-1 text-sm text-muted">
              Złożone {clock(shown.createdAt)}
              {shown.when !== "asap" ? ` · na godzinę ${clock(shown.when)}` : " · jak najszybciej"}
              {shown.customer.email ? ` · ${shown.customer.email}` : ""}
            </p>
          </div>
          <a href={telHref(shown.customer.phone)} className="btn btn-sm shrink-0">
            <Icon name="phone" size={16} /> Zadzwoń
          </a>
        </div>

        {/* the promise */}
        {!done && shown.status !== "new" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-fg/6 px-4 py-3">
            <div>
              <p className="text-sm text-muted">Obiecana godzina</p>
              <p className="display tnum text-3xl leading-none">{shown.promisedAt ? clock(shown.promisedAt) : "—"}</p>
            </div>
            <div className="flex gap-1.5">
              {[10, 20].map((m) => (
                <button key={m} type="button" disabled={busy !== null} onClick={() => run(`eta${m}:${shown.id}`, () => setOrderEta(shown.id, left + m))} className="btn btn-soft btn-sm">
                  {b(`eta${m}`) ? <Dots /> : `+${m} min`}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* driver */}
        {shown.type === "delivery" && shown.status !== "new" && (driver || canDrive) && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-fg/6 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm text-muted">Kierowca</p>
              <p className="truncate font-bold">{driver ? driver.name : "jeszcze nikt"}</p>
              {driver && shown.status === "on_the_way" && (
                <p className="text-sm text-muted">
                  {typeof shown.delivery?.etaMin === "number" ? `${shown.delivery.etaMin} min do celu · ` : ""}
                  {shown.delivery?.updatedAt ? `GPS ${ago(Math.max(0, minsBetween(shown.delivery.updatedAt, board.now)))}` : "bez GPS — kierowca nie włączył aplikacji"}
                </p>
              )}
            </div>
            <div className="flex shrink-0 gap-1.5">
              {driver && (
                <a href={telHref(driver.phone)} className="btn btn-soft btn-sm" aria-label={`Zadzwoń do: ${driver.name}`}>
                  <Icon name="phone" size={16} />
                </a>
              )}
              {canDrive && (
                <button type="button" onClick={onPick} className="btn btn-soft btn-sm">
                  {driver ? "Zmień" : "Wybierz"}
                </button>
              )}
            </div>
          </div>
        )}

        {/* what */}
        <div>
          <ul>
            {shown.lines.map((l, i) => (
              <li key={i} className="flex items-start gap-3 border-b border-line py-2.5">
                <span className="tnum grid size-8 shrink-0 place-items-center rounded-full bg-fg/8 text-sm font-bold">{l.qty}</span>
                <span className="min-w-0 flex-1 pt-1 font-semibold leading-snug">
                  {l.name}
                  {l.note && <span className="block text-sm font-normal text-muted">{l.note}</span>}
                </span>
                <span className="tnum shrink-0 pt-1 text-muted">{money(l.unitPrice * l.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 flex flex-col gap-1 text-sm">
            {(shown.packagingFee ?? 0) > 0 && <Sum label="Opakowania" value={money(shown.packagingFee ?? 0)} />}
            {shown.type === "delivery" && <Sum label="Dostawa" value={shown.deliveryFee ? money(shown.deliveryFee) : "gratis"} />}
            {shown.tip > 0 && <Sum label="Napiwek dla kierowcy" value={money(shown.tip)} />}
            <div className="mt-1 flex items-baseline justify-between gap-3 text-base">
              <dt className="font-bold">Razem</dt>
              <dd className="display tnum text-3xl leading-none">{money(shown.total)}</dd>
            </div>
          </dl>
          <p className="mt-2.5">
            <Badge tone={pay.tone}>{pay.text}</Badge>
          </p>
          {shown.note && (
            <p className="mt-3 rounded-2xl bg-saffron/25 px-4 py-3">
              <span className="block text-xs font-bold uppercase tracking-wider text-muted">Uwagi gościa</span>
              {shown.note}
            </p>
          )}
        </div>

        {/* tracking link */}
        <div>
          <p className="mb-1.5 text-sm font-semibold text-muted">Link śledzenia dla gościa</p>
          <div className="flex gap-1.5">
            <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="input min-w-0 flex-1 text-sm" aria-label="Link śledzenia" />
            <button type="button" onClick={copy} className="btn btn-soft btn-sm shrink-0" aria-label="Skopiuj link">
              <Icon name="copy" size={16} />
            </button>
            <a href={`/track/${shown.token}`} target="_blank" rel="noreferrer" className="btn btn-soft btn-sm shrink-0" aria-label="Otwórz stronę śledzenia">
              <Icon name="external" size={16} />
            </a>
          </div>
        </div>

        {/* history */}
        <div>
          <p className="mb-2 text-sm font-semibold text-muted">Historia</p>
          <ol className="flex flex-col gap-2.5">
            {shown.history.map((h, i) => (
              <li key={i} className="flex items-center gap-3">
                <span className={`size-2.5 shrink-0 rounded-full ${i === shown.history.length - 1 ? "bg-accent" : "bg-fg/25"}`} />
                <span className="flex-1 font-semibold">{statusText[h.status]}</span>
                <span className="text-sm text-muted">{whoDid(h.by, board.drivers)}</span>
                <span className="tnum text-sm text-muted">{clock(h.at)}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* actions */}
        {!done && (
          <div className="flex flex-col gap-2 border-t border-line pt-4">
            {shown.status === "new" && !awaitsPayment(shown) && (
              <div className="grid grid-cols-4 gap-1.5">
                {ETAS.map((m) => (
                  <button key={m} type="button" disabled={busy !== null} onClick={() => run(`accept${m}:${shown.id}`, () => acceptOrder(shown.id, m))} className="btn !px-0">
                    {b(`accept${m}`) ? <Dots /> : `${m} min`}
                  </button>
                ))}
              </div>
            )}
            {shown.status === "accepted" && (
              <Main onClick={() => run(`preparing:${shown.id}`, () => moveOrder(shown.id, "preparing"))} busy={b("preparing")} disabled={busy !== null} icon="fire">
                Robimy — w kuchni
              </Main>
            )}
            {(shown.status === "accepted" || shown.status === "preparing") && (
              <button type="button" disabled={busy !== null} onClick={() => run(`ready:${shown.id}`, () => moveOrder(shown.id, "ready"))} className={`btn btn-block min-h-13 ${shown.status === "accepted" ? "btn-soft" : ""}`}>
                {b("ready") ? <Dots /> : "Gotowe"}
              </button>
            )}
            {shown.status === "ready" && shown.type === "pickup" && (
              <Main onClick={async () => (await run(`picked_up:${shown.id}`, () => moveOrder(shown.id, "picked_up"))) && onClose()} busy={b("picked_up")} disabled={busy !== null} icon="bag">
                Odebrane
              </Main>
            )}
            {shown.status === "ready" && shown.type === "delivery" && (
              <Main onClick={onPick} disabled={busy !== null} icon="scooter">
                {driver ? "Zmień kierowcę" : "Wydaj kierowcy"}
              </Main>
            )}
            {(shown.status === "on_the_way" || (shown.status === "ready" && shown.type === "delivery")) && (
              <TwoTap label="Dostarczone" confirm="Na pewno dostarczone?" busy={b("delivered")} disabled={busy !== null} onConfirm={async () => (await run(`delivered:${shown.id}`, () => moveOrder(shown.id, "delivered"))) && onClose()} />
            )}
            <TwoTap danger label="Anuluj zamówienie" confirm="Tak, anuluj to zamówienie" busy={b("cancel")} disabled={busy !== null} className="btn btn-ghost btn-block" onConfirm={async () => (await run(`cancel:${shown.id}`, () => cancelOrder(shown.id))) && onClose()} />
          </div>
        )}
      </div>
    </Sheet>
  );
}

function Sum({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-muted">
      <dt>{label}</dt>
      <dd className="tnum">{value}</dd>
    </div>
  );
}
