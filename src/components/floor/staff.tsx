"use client";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState, type ReactNode } from "react";
import { Dots, Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import type { ResBrief, StaffBoard, StaffTable } from "@/lib/availability";
import type { StaffAction } from "@/lib/reservations";
import type { ReservationStatus } from "@/lib/types";
import { clock, cx, prettyPhone, telHref, toMin } from "@/lib/util";
import { byLabel, HOLD_MIN, type TableState } from "./logic";
import { FloorLegend, FloorPlan } from "./plan";

/**
 * The room as the staff sees it (Polish only): the live plan, one tap on a table to say what is
 * happening there, today's bookings with their one-tap actions and a walk-in shortcut. Shared by
 * the staff screen (/screen/<token>) and the panel (/admin/floor → "Na żywo"); the parent supplies
 * the data and the function that performs an action.
 */
export type StaffDo = (a: StaffAction) => Promise<boolean>;

const stateWord: Record<TableState, string> = { free: "Wolny", soon: "Wolny, wkrótce rezerwacja", taken: "Zajęty", blocked: "Zablokowany" };
const statusWord: Record<ReservationStatus, string> = { pending: "Do potwierdzenia", confirmed: "Potwierdzona", seated: "Przy stoliku", completed: "Zakończona", cancelled: "Odwołana", no_show: "Nie przyszli" };
const statusTone: Record<ReservationStatus, string> = {
  pending: "bg-accent text-on-accent",
  confirmed: "bg-fg/12 text-fg",
  seated: "bg-ok text-paper",
  completed: "bg-fg/8 text-muted",
  cancelled: "bg-fg/8 text-muted",
  no_show: "bg-fg/8 text-muted",
};
const isOpen = (s: ReservationStatus) => s === "pending" || s === "confirmed" || s === "seated";
const people = (n: number) => `${n} os.`;
const inMin = (min: number) => new Date(Date.now() + min * 60000).toISOString();
const span = (min: number) => (min % 60 === 0 ? `${min / 60} h` : min > 60 ? `${String(min / 60).replace(".", ",")} h` : `${min} min`);

/** The one-tap buttons a reservation offers in its current status. */
function resActions(r: ResBrief): { status: ReservationStatus; label: string; main?: boolean; confirm?: boolean }[] {
  if (r.status === "pending") return [{ status: "confirmed", label: "Potwierdź", main: true }, { status: "cancelled", label: "Odwołaj", confirm: true }];
  if (r.status === "confirmed") return [{ status: "seated", label: "Posadź", main: true }, { status: "no_show", label: "Nie przyszli", confirm: true }];
  if (r.status === "seated") return [{ status: "completed", label: "Zakończ", main: true }];
  return [];
}

export function StaffFloor({ board, act, sheetTheme = "paper", wide = false }: { board: StaffBoard; act: StaffDo; sheetTheme?: string; /** plan and list side by side on wide screens */ wide?: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [walkIn, setWalkIn] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const table = board.tables.find((t) => t.id === openId);

  const run = async (key: string, a: StaffAction, close = false) => {
    if (busy) return;
    setBusy(key);
    const ok = await act(a);
    setBusy(null);
    if (ok && close) {
      setOpenId(null);
      setWalkIn(false);
    }
  };

  const sub = useMemo(() => {
    const out: Record<string, string> = {};
    for (const t of board.tables) {
      if (t.state === "taken") out[t.id] = t.liveUntil ? `do ${clock(t.liveUntil)}` : t.current ? `do ${t.current.end}` : "";
      else if (t.state === "blocked") out[t.id] = t.liveUntil ? `do ${clock(t.liveUntil)}` : "";
      else if (t.state === "soon" && t.next) out[t.id] = t.next.time;
    }
    return out;
  }, [board.tables]);

  const open = board.reservations.filter((r) => isOpen(r.status));
  const closed = board.reservations.filter((r) => !isOpen(r.status));
  const nowMin = toMin(board.time);
  const taken = board.tables.filter((t) => t.state === "taken").length;

  return (
    <div className={cx("grid gap-5", wide && "lg:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)] lg:items-start")}>
      {/* the room */}
      <section className={cx("rounded-[var(--r-xl)] border border-line bg-card/60 p-3 sm:p-4", wide && "lg:sticky lg:top-24")}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-baseline gap-2.5">
            <span className="dot dot-live self-center" />
            <span className="display tnum text-4xl leading-none">{board.free}</span>
            <span className="text-fg/75">
              z {board.tables.length} wolnych · {taken} zajętych
            </span>
          </p>
          <button type="button" className="btn" onClick={() => setWalkIn(true)}>
            <Icon name="users" size={20} /> Goście z ulicy
          </button>
        </div>
        <FloorPlan floor={board.floor} tables={board.tables} state={board.state} sub={sub} onSelect={setOpenId} selected={openId ? [openId] : []} locale="pl" orient="auto" />
        <FloorLegend locale="pl" show={["free", "soon", "taken", "blocked"]} className="mt-3 px-1" />
      </section>

      {/* today's bookings */}
      <section>
        <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
          <h2 className="display t-4">Rezerwacje dziś</h2>
          <span className="tnum text-fg/70">{open.length}</span>
        </div>
        {open.length === 0 && <p className="rounded-3xl border border-dashed border-line px-4 py-6 text-center text-fg/70">Na dziś nie ma już otwartych rezerwacji.</p>}
        <ul className="space-y-2.5">
          <AnimatePresence initial={false}>
            {open.map((r) => (
              <motion.li key={r.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ type: "spring", stiffness: 420, damping: 34 }}>
                <ResCard r={r} late={r.status === "confirmed" && r.date === board.date ? nowMin - toMin(r.time) : 0} busy={busy} run={run} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {closed.length > 0 && (
          <div className="mt-4">
            <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-3 text-left text-fg/70" onClick={() => setShowClosed((v) => !v)} aria-expanded={showClosed}>
              <span>Zamknięte dziś: {closed.length}</span>
              <Icon name="chevron" size={18} className={cx("transition-transform", showClosed ? "-rotate-90" : "rotate-90")} />
            </button>
            {showClosed && (
              <ul className="mt-1 space-y-1.5">
                {closed.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 rounded-2xl bg-fg/[0.05] px-3 py-2 text-fg/70">
                    <span className="tnum w-14 shrink-0 font-semibold">{r.time}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {r.name} · {people(r.guests)}
                    </span>
                    <span className="shrink-0 text-sm">{statusWord[r.status]}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* one table */}
      <Sheet open={!!table} onClose={() => setOpenId(null)} theme={sheetTheme} title={table ? `Stolik ${table.label} · ${people(table.seats)}` : undefined}>
        {table && <TableSheet t={table} duration={board.durationMin} busy={busy} run={run} />}
      </Sheet>

      {/* walk-in */}
      <Sheet open={walkIn} onClose={() => setWalkIn(false)} theme={sheetTheme} title="Goście z ulicy">
        <WalkIn board={board} busy={busy} run={run} />
      </Sheet>
    </div>
  );
}

type Run = (key: string, a: StaffAction, close?: boolean) => Promise<void>;

function ResCard({ r, late, busy, run }: { r: ResBrief; late: number; busy: string | null; run: Run }) {
  const [armed, setArmed] = useState<ReservationStatus | null>(null);
  return (
    <article className={cx("rounded-3xl border bg-card p-3.5", r.status === "pending" ? "border-accent" : "border-line")}>
      <div className="flex items-center gap-3">
        <p className="display tnum shrink-0 text-[2rem] leading-none">{r.time}</p>
        <p className="min-w-0 flex-1 text-lg font-semibold leading-tight [overflow-wrap:anywhere]">{r.name}</p>
        <p className="display tnum shrink-0 text-2xl leading-none text-fg/80">{people(r.guests)}</p>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-fg/75">
        <span className={cx("rounded-full px-2.5 py-0.5 text-sm font-semibold", statusTone[r.status])}>{statusWord[r.status]}</span>
        <span>
          {r.tables ? `stolik ${r.tables}` : "bez stolika"} · do <span className="tnum">{r.end}</span>
        </span>
      </p>
      {(r.note || r.occasion || late >= HOLD_MIN) && (
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-fg/85">
          {late >= HOLD_MIN && <span className="font-semibold text-accent">spóźnieni {late} min</span>}
          {r.occasion && <span>{r.occasion}</span>}
          {r.note && <span className="[overflow-wrap:anywhere]">„{r.note}”</span>}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {resActions(r).map((a) => {
          const key = `${r.id}:${a.status}`;
          const ask = a.confirm && armed !== a.status;
          return (
            <button
              key={a.status}
              type="button"
              disabled={!!busy}
              className={cx("btn", a.main ? "min-w-32 flex-1" : "btn-ghost")}
              onClick={() => {
                if (ask) {
                  setArmed(a.status);
                  setTimeout(() => setArmed((v) => (v === a.status ? null : v)), 3500);
                  return;
                }
                setArmed(null);
                void run(key, { action: "reservation", id: r.id, status: a.status });
              }}
            >
              {busy === key ? <Dots /> : a.confirm && armed === a.status ? "Na pewno?" : a.label}
            </button>
          );
        })}
        <a href={telHref(r.phone)} className="btn btn-ghost" aria-label={`Zadzwoń: ${prettyPhone(r.phone)}`}>
          <Icon name="phone" size={18} />
        </a>
      </div>
    </article>
  );
}

function TableSheet({ t, duration, busy, run }: { t: StaffTable; duration: number; busy: string | null; run: Run }) {
  const until = t.liveUntil ? clock(t.liveUntil) : null;
  const times = [...new Set([45, 60, 90, duration])].sort((a, b) => a - b);
  const set = (key: string, live: "free" | "occupied" | "blocked", extra: { until?: string; note?: string } = {}) => run(`${t.id}:${key}`, { action: "table", tableId: t.id, live, ...extra }, true);
  const Btn = ({ k, children, onClick, className = "btn btn-soft" }: { k: string; children: ReactNode; onClick: () => void; className?: string }) => (
    <button type="button" className={className} disabled={!!busy} onClick={onClick}>
      {busy === `${t.id}:${k}` ? <Dots /> : children}
    </button>
  );
  return (
    <div className="space-y-5 pb-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="chip chip-accent">{stateWord[t.state]}</span>
        {t.live !== "free" && until && <span className="tnum font-semibold">do {until}</span>}
        {t.liveNote && <span className="text-fg/80">{t.liveNote}</span>}
      </div>

      {t.current && (
        <div className="rounded-2xl border border-line p-3">
          <p className="text-sm text-muted">Teraz</p>
          <p className="font-semibold">
            <span className="tnum">
              {t.current.time}–{t.current.end}
            </span>{" "}
            · {t.current.name} · {people(t.current.guests)}
          </p>
          <p className="text-fg/75">{statusWord[t.current.status]}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {resActions(t.current).map((a) => (
              <Btn key={a.status} k={`r-${a.status}`} className={a.main ? "btn flex-1" : "btn btn-ghost"} onClick={() => void run(`${t.id}:r-${a.status}`, { action: "reservation", id: t.current!.id, status: a.status }, true)}>
                {a.label}
              </Btn>
            ))}
          </div>
        </div>
      )}
      {t.next && (
        <p className="flex items-start gap-2.5 rounded-2xl bg-fg/[0.06] p-3">
          <Icon name="calendar" size={20} className="mt-0.5 shrink-0 text-accent" />
          <span>
            Następna rezerwacja: <b className="tnum">{t.next.time}</b> · {t.next.name} · {people(t.next.guests)}
          </span>
        </p>
      )}

      {t.live !== "free" && (
        <Btn k="free" className="btn btn-lg btn-block" onClick={() => void set("free", "free")}>
          <Icon name="check" size={22} /> Stolik wolny
        </Btn>
      )}

      {t.live !== "blocked" && (
        <div>
          <p className="mb-2 font-semibold">{t.live === "occupied" ? "Zajęty jeszcze przez" : "Zajęty na"}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {times.map((m) => (
              <Btn key={m} k={`o${m}`} className={t.live === "free" && m === duration ? "btn" : "btn btn-soft"} onClick={() => void set(`o${m}`, "occupied", { until: inMin(m), note: t.liveNote })}>
                {span(m)}
              </Btn>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 font-semibold">{t.live === "blocked" ? "Zmień blokadę" : "Zablokuj (nie sadzamy, nie rezerwujemy)"}</p>
        <div className="grid grid-cols-3 gap-2">
          <Btn k="b60" onClick={() => void set("b60", "blocked", { until: inMin(60) })}>
            1 h
          </Btn>
          <Btn k="bday" onClick={() => void set("bday", "blocked", { until: "23:59" })}>
            Do końca dnia
          </Btn>
          <Btn k="ball" onClick={() => void set("ball", "blocked")}>
            Do odwołania
          </Btn>
        </div>
      </div>
    </div>
  );
}

function WalkIn({ board, busy, run }: { board: StaffBoard; busy: string | null; run: Run }) {
  const [guests, setGuests] = useState(2);
  const options = useMemo(() => {
    const free = board.tables.filter((t) => (t.state === "free" || t.state === "soon") && t.seats >= guests);
    // the snuggest table first; one with a booking coming up goes last
    return free.sort((a, b) => Number(a.state === "soon") - Number(b.state === "soon") || a.seats - b.seats || byLabel(a, b)).slice(0, 8);
  }, [board.tables, guests]);
  return (
    <div className="space-y-4 pb-2">
      <div className="flex items-center justify-between gap-4">
        <p className="font-semibold">Ile osób?</p>
        <Stepper value={guests} onChange={setGuests} min={1} max={20} />
      </div>
      {options.length === 0 && <p className="rounded-2xl bg-fg/[0.06] p-4 text-center">Nie ma teraz wolnego stolika na {people(guests)} Spróbuj połączyć dwa sąsiednie.</p>}
      <ul className="space-y-2">
        {options.map((t) => {
          const key = `${t.id}:walk`;
          return (
            <li key={t.id}>
              <button
                type="button"
                disabled={!!busy}
                className="flex min-h-16 w-full items-center gap-4 rounded-2xl border border-line bg-card px-4 py-2.5 text-left transition-transform active:scale-[0.98]"
                onClick={() => void run(key, { action: "table", tableId: t.id, live: "occupied", until: t.next ? t.next.time : undefined, note: `Z ulicy · ${people(guests)}` }, true)}
              >
                <span className="display tnum w-12 shrink-0 text-center text-4xl leading-none text-accent">{t.label}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {people(t.seats)}
                    {t.seats - guests >= 3 ? " · duży na tę grupę" : ""}
                  </span>
                  <span className="block text-fg/75">{t.next ? `Rezerwacja o ${t.next.time} (${t.next.name})` : "Wolny do końca dnia"}</span>
                </span>
                {busy === key ? <Dots /> : <Icon name="arrow" size={22} className="shrink-0" />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
