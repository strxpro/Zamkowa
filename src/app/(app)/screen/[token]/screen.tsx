"use client";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ScreenData, ScreenOrder } from "@/app/api/screen/[token]/route";
import { StaffFloor, type StaffDo } from "@/components/floor/staff";
import { Logo } from "@/components/site/logo";
import { Mark } from "@/components/ui/mark";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import type { OrderStatus } from "@/lib/types";
import { api, useLive } from "@/lib/use-live";
import { clock, cx, money, prettyPhone } from "@/lib/util";

/**
 * The staff screen (Polish only, dark, readable from across the room). Two big tabs:
 *   Sala    — the live floor, today's bookings, walk-ins
 *   Kuchnia — open orders as tickets with one big button each
 * Everything is polled every 5 s; every tap is one POST to /api/screen/<token>.
 */
type Tab = "sala" | "kuchnia";

const statusWord: Record<OrderStatus, string> = { new: "Nowe", accepted: "Przyjęte", preparing: "W kuchni", ready: "Gotowe", on_the_way: "W drodze", delivered: "Dostarczone", picked_up: "Odebrane", cancelled: "Anulowane" };
const stepWord: Partial<Record<OrderStatus, string>> = { accepted: "Przyjmij", preparing: "Robimy", ready: "Gotowe", on_the_way: "Wyjechało", delivered: "Dostarczone", picked_up: "Odebrane" };

/** The single most likely next step of a ticket. */
function mainStep(o: ScreenOrder): OrderStatus | undefined {
  const order: OrderStatus[] = o.type === "delivery" ? ["accepted", "preparing", "ready", "on_the_way", "delivered"] : ["accepted", "preparing", "ready", "picked_up"];
  return order.find((s) => o.next.includes(s) && order.indexOf(s) > order.indexOf(o.status));
}

function beep() {
  try {
    const Ctor = window.AudioContext;
    const ctx = new Ctor();
    [0, 0.22].forEach((at, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = i ? 1175 : 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.22);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    // no sound on this device: the tab badge still shows the new ticket
  }
}

export function Screen({ token }: { token: string }) {
  const url = `/api/screen/${token}`;
  const { data, error, refresh } = useLive<ScreenData>(url, 5000);
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("sala");
  const [sound, setSound] = useState(false);
  const [time, setTime] = useState("");
  const seen = useRef<Set<string> | null>(null);

  // a wall tablet: bigger type on bigger screens, dark page behind everything, screen kept awake
  useEffect(() => {
    const html = document.documentElement;
    const prevSize = html.style.fontSize;
    const prevTheme = document.body.dataset.theme;
    html.style.fontSize = "clamp(16px, 0.9vw + 9.5px, 22px)";
    document.body.dataset.theme = "ink";
    setSound(localStorage.getItem("zk-screen-sound") === "1");
    setTab(localStorage.getItem("zk-screen-tab") === "kuchnia" ? "kuchnia" : "sala");
    let lock: WakeLockSentinel | undefined;
    const wake = () => {
      if (document.visibilityState === "visible") void navigator.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    };
    wake();
    document.addEventListener("visibilitychange", wake);
    const tick = () => setTime(clock(Date.now()));
    tick();
    const id = setInterval(tick, 10000);
    return () => {
      html.style.fontSize = prevSize;
      if (prevTheme) document.body.dataset.theme = prevTheme;
      document.removeEventListener("visibilitychange", wake);
      void lock?.release().catch(() => {});
      clearInterval(id);
    };
  }, []);

  // a ticket nobody has seen yet: ring (if the bell is on)
  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.orders.map((o) => o.id));
    if (seen.current && sound && data.orders.some((o) => o.status === "new" && !seen.current!.has(o.id))) beep();
    seen.current = ids;
  }, [data, sound]);

  const post = useCallback(
    async (body: unknown) => {
      try {
        const r = await api<{ ok?: string }>(url, body);
        if (r.ok) toast(r.ok, { icon: "check" });
        await refresh();
        return true;
      } catch (e) {
        toast((e as Error).message || "Nie udało się. Spróbuj jeszcze raz.", { tone: "bad" });
        await refresh();
        return false;
      }
    },
    [url, toast, refresh],
  );
  const act: StaffDo = post;

  const pick = (t: Tab) => {
    setTab(t);
    localStorage.setItem("zk-screen-tab", t);
  };
  const fresh = data?.orders.filter((o) => o.status === "new").length ?? 0;

  return (
    <main data-theme="ink" className="flex min-h-dvh flex-col bg-bg text-fg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 px-3 py-2.5 backdrop-blur sm:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Logo tone="mono" className="hidden h-9 w-auto shrink-0 sm:block" />
          <p className="display tnum text-4xl leading-none" aria-label="Godzina">
            {time || "--:--"}
          </p>
          <Segmented<Tab>
            className="order-last w-full sm:order-none sm:w-auto [&>*]:flex-1"
            value={tab}
            onChange={pick}
            options={[
              { value: "sala", label: <TabLabel icon="table" text="Sala" count={data ? `${data.free}/${data.tables.length}` : undefined} /> },
              { value: "kuchnia", label: <TabLabel icon="utensils" text="Kuchnia" count={data ? String(data.orders.length) : undefined} hot={fresh > 0} /> },
            ]}
          />
          <div className="ml-auto flex items-center gap-2">
            {error && (
              <span className="chip" role="status">
                <Icon name="alert" size={16} /> Brak połączenia
              </span>
            )}
            <button
              type="button"
              className={cx("btn btn-sm", sound ? "" : "btn-ghost")}
              aria-pressed={sound}
              onClick={() => {
                const next = !sound;
                setSound(next);
                localStorage.setItem("zk-screen-sound", next ? "1" : "0");
                if (next) beep();
              }}
            >
              <Icon name="bell" size={18} /> {sound ? "Dźwięk wł." : "Dźwięk wył."}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost hidden sm:inline-flex"
              aria-label="Pełny ekran"
              onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {})}
            >
              <Icon name="monitor" size={18} />
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 px-3 pb-8 pt-4 sm:px-5">
        {!data ? (
          <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
            <div className="skeleton h-[60vh] rounded-[var(--r-xl)]" />
            <div className="skeleton h-[60vh] rounded-[var(--r-xl)]" />
          </div>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0, x: tab === "sala" ? -24 : 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
              {tab === "sala" ? <StaffFloor board={data} act={act} sheetTheme="ink" wide /> : <Kitchen data={data} post={post} />}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </main>
  );
}

function TabLabel({ icon, text, count, hot }: { icon: "table" | "utensils"; text: string; count?: string; hot?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 px-2 py-1 text-lg font-semibold sm:px-4 sm:text-xl">
      <Icon name={icon} size={22} /> {text}
      {count !== undefined && (
        <span className="tnum inline-flex items-center gap-1.5 text-base opacity-80">
          {hot && <span className="dot dot-live" />}
          {count}
        </span>
      )}
    </span>
  );
}

function Kitchen({ data, post }: { data: ScreenData; post: (body: unknown) => Promise<boolean> }) {
  const orders = [...data.orders].sort((a, b) => Number(b.status === "new") - Number(a.status === "new") || a.createdAt.localeCompare(b.createdAt));
  if (!orders.length)
    return (
      <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
        <div className="w-36">
          <Mark mood="sleep" />
        </div>
        <h2 className="display t-3 mt-4">Kuchnia ma spokój</h2>
        <p className="lead mt-2 text-fg/75">Nowe zamówienia pojawią się tutaj same.</p>
      </div>
    );
  return (
    <ul className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <AnimatePresence initial={false}>
        {orders.map((o) => (
          <motion.li key={o.id} layout initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: "spring", stiffness: 400, damping: 32 }}>
            <Ticket o={o} now={data.now} post={post} />
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

function Ticket({ o, now, post }: { o: ScreenOrder; now: string; post: (body: unknown) => Promise<boolean> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const waited = Math.max(0, Math.round((Date.parse(now) - Date.parse(o.createdAt)) / 60000));
  const isNew = o.status === "new";
  const main = mainStep(o);
  const go = async (status: OrderStatus, etaMin?: number) => {
    if (busy) return;
    setBusy(`${status}${etaMin ?? ""}`);
    await post({ action: "order", id: o.id, status, etaMin });
    setBusy(null);
  };
  const due = o.promisedAt ? clock(o.promisedAt) : o.when !== "asap" ? clock(o.when) : null;
  return (
    <article className={cx("flex flex-col rounded-[var(--r-xl)] border-2 bg-card p-4", isNew ? "border-accent" : "border-line")}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="display tnum text-[2.6rem] leading-none">{o.code}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className={cx("chip", isNew && "chip-accent")}>{statusWord[o.status]}</span>
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Icon name={o.type === "delivery" ? "scooter" : "bag"} size={20} /> {o.type === "delivery" ? "Dostawa" : "Odbiór"}
            </span>
          </p>
        </div>
        <div className="text-right">
          <p className={cx("display tnum text-3xl leading-none", waited >= 30 && "text-accent")}>{waited} min</p>
          {due && <p className="tnum mt-1 text-fg/75">na {due}</p>}
        </div>
      </header>

      <ul className="mt-4 space-y-2 border-t border-line pt-3.5">
        {o.lines.map((l, i) => (
          <li key={i} className="flex gap-3 text-xl font-semibold leading-snug">
            <span className="tnum w-9 shrink-0 text-accent">{l.qty}×</span>
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {l.name}
              {l.note && <span className="block text-base font-normal text-fg/80">{l.note}</span>}
            </span>
          </li>
        ))}
      </ul>
      {o.note && (
        <p className="mt-3 flex items-start gap-2.5 rounded-2xl bg-accent/15 p-3 font-semibold">
          <Icon name="chat" size={20} className="mt-0.5 shrink-0 text-accent" /> <span className="[overflow-wrap:anywhere]">{o.note}</span>
        </p>
      )}
      <p className="mt-3 text-fg/75">
        {o.name} · <span className="tnum">{prettyPhone(o.phone)}</span>
        {o.street && <span className="block">{o.street}</span>}
        <span className="block">
          {o.paid ? "Opłacone online" : `Do zapłaty: ${money(o.total)}`}
          {o.tip > 0 && ` · w tym napiwek ${money(o.tip)}`}
        </span>
      </p>

      <div className="mt-4 space-y-2">
        {isNew ? (
          <>
            <p className="font-semibold">Przyjmij — gotowe za:</p>
            <div className="grid grid-cols-4 gap-2">
              {[20, 30, 45, 60].map((m) => (
                <button key={m} type="button" className={cx("btn px-2", m !== 30 && "btn-soft")} disabled={!!busy} onClick={() => void go("accepted", m)}>
                  {busy === `accepted${m}` ? <Dots /> : `${m} min`}
                </button>
              ))}
            </div>
          </>
        ) : (
          main && (
            <button type="button" className="btn btn-lg btn-block" disabled={!!busy} onClick={() => void go(main)}>
              {busy === main ? <Dots /> : stepWord[main]}
            </button>
          )
        )}
        {o.next.includes("cancelled") && (o.status === "new" || o.status === "accepted") && (
          <button
            type="button"
            className="btn btn-ghost btn-block"
            disabled={!!busy}
            onClick={() => {
              if (!armed) {
                setArmed(true);
                setTimeout(() => setArmed(false), 3500);
                return;
              }
              void go("cancelled");
            }}
          >
            {busy === "cancelled" ? <Dots /> : armed ? "Na pewno anulować?" : "Anuluj zamówienie"}
          </button>
        )}
      </div>
    </article>
  );
}
