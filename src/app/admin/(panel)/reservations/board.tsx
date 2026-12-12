"use client";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { byLabel, type TableState } from "@/components/floor/logic";
import { FloorLegend, FloorPlan } from "@/components/floor/plan";
import { Dots, Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import type { ResBrief, StaffBoard } from "@/lib/availability";
import type { ReservationStatus } from "@/lib/types";
import { addDays, cx, longDate, prettyPhone, telHref, toMin } from "@/lib/util";
import { Badge, Card, Empty, SectionTitle, type Tone } from "../ui";
import { ActionButton } from "../ui-client";
import { addReservation, changeTable, roomAt, setStatus } from "./actions";

const statusWord: Record<ReservationStatus, string> = { pending: "Do potwierdzenia", confirmed: "Potwierdzona", seated: "Przy stoliku", completed: "Zakończona", cancelled: "Odwołana", no_show: "Nie przyszli" };
const statusTone: Record<ReservationStatus, Tone> = { pending: "warn", confirmed: "info", seated: "ok", completed: "muted", cancelled: "muted", no_show: "bad" };
const sourceWord: Record<ResBrief["source"], string> = { web: "online", admin: "na miejscu", phone: "telefon", telegram: "Telegram", pos: "kasa" };
const isOpen = (s: ReservationStatus) => s === "pending" || s === "confirmed" || s === "seated";
const people = (n: number) => `${n} os.`;

type Waiting = { id: string; date: string; time: string; name: string; guests: number };

export function ReservationsBoard({ board, today, tomorrow, waiting }: { board: StaffBoard; today: string; tomorrow: string; waiting: Waiting[] }) {
  const router = useRouter();
  const date = board.date;
  const go = (d: string) => router.push(d === today ? "/admin/reservations" : `/admin/reservations?date=${d}`);
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<ResBrief | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  const open = board.reservations.filter((r) => isOpen(r.status));
  const closed = board.reservations.filter((r) => !isOpen(r.status));
  const groups = useMemo(() => {
    const out: { time: string; list: ResBrief[] }[] = [];
    for (const r of open) {
      const g = out.find((x) => x.time === r.time);
      if (g) g.list.push(r);
      else out.push({ time: r.time, list: [r] });
    }
    return out;
  }, [open]);
  const guests = open.reduce((s, r) => s + r.guests, 0);

  return (
    <>
      {/* other days still waiting for an answer */}
      {waiting.length > 0 && (
        <Card theme="saffron">
          <p className="font-semibold">Czekają na potwierdzenie w inne dni</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {waiting.slice(0, 8).map((w) => (
              <li key={w.id}>
                <Link href={`/admin/reservations?date=${w.date}`} className="chip">
                  <span className="tnum">
                    {longDate(w.date, "pl", { day: "numeric", month: "short" })}, {w.time}
                  </span>{" "}
                  · {w.name} · {people(w.guests)}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* day switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-full bg-fg/8 p-1">
          <button type="button" className="grid size-11 place-items-center rounded-full" aria-label="Poprzedni dzień" onClick={() => go(addDays(date, -1))}>
            <Icon name="chevron" size={20} className="rotate-180" />
          </button>
          {[
            { d: today, label: "Dziś" },
            { d: tomorrow, label: "Jutro" },
          ].map((x) => (
            <button key={x.d} type="button" onClick={() => go(x.d)} aria-pressed={date === x.d} className={cx("relative h-11 rounded-full px-4 font-semibold", date === x.d ? "text-on-accent" : "text-fg/80")}>
              {date === x.d && <motion.span layoutId="res-day" className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              <span className="relative">{x.label}</span>
            </button>
          ))}
          <button type="button" className="grid size-11 place-items-center rounded-full" aria-label="Następny dzień" onClick={() => go(addDays(date, 1))}>
            <Icon name="chevron" size={20} />
          </button>
        </div>
        <label className="relative inline-flex h-11 items-center gap-2 rounded-full border border-line px-4 font-semibold">
          <Icon name="calendar" size={18} />
          <span className="first-letter:uppercase">{longDate(date, "pl", { weekday: "short", day: "numeric", month: "long" })}</span>
          <input type="date" value={date} onChange={(e) => e.target.value && go(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Wybierz dzień" />
        </label>
        <button type="button" className="btn ml-auto max-sm:w-full" onClick={() => setAdding(true)}>
          <Icon name="plus" size={20} /> Dodaj rezerwację
        </button>
      </div>

      {/* the list */}
      <Card>
        <SectionTitle
          action={
            <span className="tnum text-muted">
              {open.length} rez. · {people(guests)}
            </span>
          }
        >
          <span className="first-letter:uppercase">{date === today ? "Dziś" : date === tomorrow ? "Jutro" : longDate(date, "pl")}</span>
        </SectionTitle>
        {open.length === 0 ? (
          <Empty icon="calendar" title="Brak rezerwacji na ten dzień" text="Nowe pojawią się tutaj same. Rezerwację z telefonu dodasz przyciskiem wyżej." />
        ) : (
          <div className="space-y-5">
            {groups.map((g) => (
              <div key={g.time} className="grid gap-2 sm:grid-cols-[5.5rem_1fr]">
                <p className="display tnum text-4xl leading-none sm:pt-3">{g.time}</p>
                <ul className="space-y-2">
                  <AnimatePresence initial={false}>
                    {g.list.map((r) => (
                      <motion.li key={r.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className={cx("rounded-3xl border p-3.5", r.status === "pending" ? "border-accent bg-accent/[0.06]" : "border-line")}>
                        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                          <p className="text-lg font-semibold leading-tight">
                            {r.name} <span className="text-muted">· {people(r.guests)}</span>
                          </p>
                          <Badge tone={statusTone[r.status]} dot={r.status === "pending"}>
                            {statusWord[r.status]}
                          </Badge>
                        </div>
                        <p className="mt-1 text-muted">
                          {r.tables ? `Stolik ${r.tables}` : "Bez stolika"} · do <span className="tnum">{r.end}</span> · {sourceWord[r.source]} · <span className="tnum">{r.code}</span>
                        </p>
                        {(r.note || r.occasion) && (
                          <p className="mt-1.5 [overflow-wrap:anywhere]">
                            {r.occasion && <span className="font-semibold">{r.occasion}</span>}
                            {r.occasion && r.note ? " · " : ""}
                            {r.note && <span>„{r.note}”</span>}
                          </p>
                        )}
                        <div className="mt-3 flex flex-wrap gap-2">
                          {r.status === "pending" && (
                            <ActionButton className="btn btn-sm" action={() => setStatus(r.id, "confirmed")}>
                              <Icon name="check" size={18} /> Potwierdź
                            </ActionButton>
                          )}
                          {r.status === "confirmed" && date === today && (
                            <ActionButton className="btn btn-sm" action={() => setStatus(r.id, "seated")}>
                              Posadź
                            </ActionButton>
                          )}
                          {r.status === "seated" && (
                            <ActionButton className="btn btn-sm" action={() => setStatus(r.id, "completed")}>
                              Zakończ
                            </ActionButton>
                          )}
                          {r.status === "confirmed" && date <= today && (
                            <ActionButton className="btn btn-sm btn-soft" confirm="Na pewno?" action={() => setStatus(r.id, "no_show")}>
                              Nie przyszli
                            </ActionButton>
                          )}
                          <button type="button" className="btn btn-sm btn-soft" onClick={() => setMoving(r)}>
                            <Icon name="table" size={18} /> Zmień stolik
                          </button>
                          {r.status !== "seated" && (
                            <ActionButton className="btn btn-sm btn-ghost" confirm="Odwołać?" action={() => setStatus(r.id, "cancelled")}>
                              Odwołaj
                            </ActionButton>
                          )}
                          {r.phone && (
                            <a href={telHref(r.phone)} className="btn btn-sm btn-ghost">
                              <Icon name="phone" size={16} /> <span className="tnum">{prettyPhone(r.phone)}</span>
                            </a>
                          )}
                        </div>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </div>
            ))}
          </div>
        )}
        {closed.length > 0 && (
          <div className="mt-5 border-t border-line pt-3">
            <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 text-left font-semibold text-muted" onClick={() => setShowClosed((v) => !v)} aria-expanded={showClosed}>
              Zamknięte: {closed.length}
              <Icon name="chevron" size={18} className={cx("transition-transform", showClosed ? "-rotate-90" : "rotate-90")} />
            </button>
            {showClosed && (
              <ul className="mt-1 divide-y divide-line">
                {closed.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                    <span className="tnum w-14 font-semibold">{r.time}</span>
                    <span className="min-w-0 flex-1">
                      {r.name} · {people(r.guests)}
                    </span>
                    <Badge tone={statusTone[r.status]}>{statusWord[r.status]}</Badge>
                    {(r.status === "cancelled" || r.status === "no_show") && date >= today && (
                      <ActionButton className="btn btn-sm btn-ghost" action={() => setStatus(r.id, "confirmed")}>
                        Przywróć
                      </ActionButton>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      <RoomPreview board={board} today={today} />

      <Sheet open={adding} onClose={() => setAdding(false)} title="Nowa rezerwacja" size="lg">
        {adding && <AddForm board={board} today={today} onDone={() => setAdding(false)} />}
      </Sheet>
      <Sheet open={!!moving} onClose={() => setMoving(null)} title={moving ? `Stolik dla: ${moving.name}` : undefined}>
        {moving && <MoveForm board={board} r={moving} onDone={() => setMoving(null)} />}
      </Sheet>
    </>
  );
}

/* ───────────────────────────── the room at a chosen hour ───────────────────────────── */

function RoomPreview({ board, today }: { board: StaffBoard; today: string }) {
  const times = useMemo(() => {
    const set = new Set(board.reservations.filter((r) => isOpen(r.status)).map((r) => r.time));
    if (board.date === today) set.add(board.time);
    for (const t of ["12:00", "15:00", "18:00", "20:00"]) set.add(t);
    return [...set].sort();
  }, [board.reservations, board.date, board.time, today]);
  const [time, setTime] = useState(board.date === today ? board.time : "18:00");
  const [state, setState] = useState<Record<string, TableState> | null>(null);
  const [pending, start] = useTransition();
  const stamp = board.reservations.map((r) => `${r.id}${r.status}${r.tables}`).join("|");

  useEffect(() => {
    let live = true;
    start(async () => {
      const r = await roomAt(board.date, time, 2);
      if (live && !("error" in r)) setState(r.state);
    });
    return () => {
      live = false;
    };
  }, [board.date, time, stamp]);

  const sub = useMemo(() => {
    const out: Record<string, string> = {};
    const at = toMin(time);
    for (const r of board.reservations) {
      if (!isOpen(r.status)) continue;
      const from = toMin(r.time);
      const to = toMin(r.end) <= from ? 1440 : toMin(r.end);
      if (at >= from && at < to) for (const id of r.tableIds) out[id] = r.name.split(" ")[0].slice(0, 9);
      else if (from > at && from - at <= board.durationMin) for (const id of r.tableIds) out[id] ??= r.time;
    }
    return out;
  }, [board.reservations, board.durationMin, time]);

  return (
    <Card>
      <SectionTitle action={pending ? <Dots /> : undefined}>Sala o wybranej godzinie</SectionTitle>
      <div className="no-scrollbar -mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {times.map((t) => (
          <button key={t} type="button" onClick={() => setTime(t)} aria-pressed={t === time} className={cx("relative h-11 shrink-0 rounded-full px-4 font-semibold tnum", t === time ? "text-on-accent" : "bg-fg/8")}>
            {t === time && <motion.span layoutId="res-preview-time" className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
            <span className="relative">{board.date === today && t === board.time ? `teraz (${t})` : t}</span>
          </button>
        ))}
      </div>
      {state ? <FloorPlan floor={board.floor} tables={board.tables} state={state} sub={sub} locale="pl" orient="auto" /> : <div className="skeleton aspect-[3/2] rounded-3xl" />}
      <FloorLegend locale="pl" show={["free", "soon", "taken", "blocked"]} className="mt-3" />
    </Card>
  );
}

/* ───────────────────────────── table picker shared by "add" and "move" ───────────────────────────── */

function TablePicker({ board, state, picked, onToggle, force }: { board: StaffBoard; state: Record<string, TableState> | null; picked: string[]; onToggle: (id: string) => void; force: boolean }) {
  const tables = [...board.tables].sort(byLabel);
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
      {tables.map((t) => {
        const st = state?.[t.id] ?? "free";
        const busy = st === "taken" || st === "blocked";
        const on = picked.includes(t.id);
        return (
          <button
            key={t.id}
            type="button"
            disabled={busy && !force && !on}
            aria-pressed={on}
            onClick={() => onToggle(t.id)}
            title={busy ? "Zajęty o tej porze" : st === "soon" ? "Wkrótce potem rezerwacja" : "Wolny"}
            className={cx(
              "flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 px-1 py-1.5 leading-tight transition-transform active:scale-95",
              on ? "border-accent bg-accent text-on-accent" : busy ? "border-transparent bg-fg/8 text-muted" : st === "soon" ? "border-dashed border-accent" : "border-accent/60",
              busy && !force && !on && "opacity-50",
            )}
          >
            <span className="tnum text-lg font-bold">{t.label}</span>
            <span className="text-xs">{busy ? "zajęty" : people(t.seats)}</span>
          </button>
        );
      })}
    </div>
  );
}

function useRoom(date: string, time: string, guests: number, exceptId?: string) {
  const [room, setRoom] = useState<{ state: Record<string, TableState>; suggested: string[] } | null>(null);
  useEffect(() => {
    let live = true;
    setRoom(null);
    const id = setTimeout(async () => {
      const r = await roomAt(date, time, guests, exceptId);
      if (live && !("error" in r)) setRoom(r);
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [date, time, guests, exceptId]);
  return room;
}

/* ───────────────────────────── add by hand ───────────────────────────── */

function AddForm({ board, today, onDone }: { board: StaffBoard; today: string; onDone: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const nextSlot = () => {
    const m = Math.min(23 * 60 + 30, Math.ceil((toMin(board.time) + 15) / 30) * 30);
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };
  const [date, setDate] = useState(board.date < today ? today : board.date);
  const [time, setTime] = useState(board.date === today ? nextSlot() : "18:00");
  const [guests, setGuests] = useState(2);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [source, setSource] = useState<"phone" | "admin">("phone");
  const [picked, setPicked] = useState<string[]>([]);
  const [force, setForce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const room = useRoom(date, time, guests);
  const label = (id: string) => board.tables.find((t) => t.id === id)?.label ?? id;

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await addReservation({ date, time, guests, name, phone, note, source, tableIds: picked, force });
      if (r.error) return setError(r.error);
      toast(r.ok ?? "Zapisane", { icon: "check" });
      router.refresh();
      onDone();
    });

  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="field">
          <span>Dzień</span>
          <input type="date" className="input" value={date} min={today} onChange={(e) => e.target.value && setDate(e.target.value)} required />
        </label>
        <label className="field">
          <span>Godzina</span>
          <input type="time" className="input" value={time} step={900} onChange={(e) => e.target.value && setTime(e.target.value.slice(0, 5))} required />
        </label>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="font-semibold">Liczba osób</span>
        <Stepper value={guests} onChange={setGuests} min={1} max={60} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">
          <span>Imię / nazwisko</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" required minLength={2} maxLength={80} />
        </label>
        <label className="field">
          <span>Telefon</span>
          <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="off" maxLength={30} />
        </label>
      </div>
      <label className="field">
        <span>Uwagi</span>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="np. krzesełko dla dziecka, urodziny" />
      </label>
      <div className="flex gap-2">
        {(
          [
            { v: "phone", label: "Z telefonu" },
            { v: "admin", label: "Na miejscu" },
          ] as const
        ).map((s) => (
          <button key={s.v} type="button" aria-pressed={source === s.v} onClick={() => setSource(s.v)} className={cx("chip min-h-11 px-4", source === s.v && "chip-accent")}>
            {s.label}
          </button>
        ))}
      </div>

      <div>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <span className="font-semibold">Stolik</span>
          <span className="text-sm text-muted">
            {picked.length ? `wybrany: ${picked.map(label).join(" + ")}` : room ? (room.suggested.length ? `sam dobiorę: ${room.suggested.map(label).join(" + ")}` : "brak wolnego na tyle osób") : "sprawdzam salę…"}
          </span>
        </div>
        <TablePicker board={board} state={room?.state ?? null} picked={picked} force={force} onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} />
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-fg/[0.05] px-3 py-2">
        <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={force} onChange={(e) => setForce(e.target.checked)} />
        <span>
          <b>Mimo zajętości</b> <span className="text-muted">— zapisz nawet poza godzinami albo na zajęty stolik</span>
        </span>
      </label>

      {error && (
        <p role="alert" className="rounded-2xl bg-bad/10 px-3 py-2.5 font-semibold text-bad">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-lg btn-block" disabled={busy}>
        {busy ? <Dots /> : "Zapisz rezerwację"}
      </button>
    </form>
  );
}

/* ───────────────────────────── change table ───────────────────────────── */

function MoveForm({ board, r, onDone }: { board: StaffBoard; r: ResBrief; onDone: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [picked, setPicked] = useState<string[]>(r.tableIds);
  const [force, setForce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const room = useRoom(r.date, r.time, r.guests, r.id);
  const seats = picked.reduce((s, id) => s + (board.tables.find((t) => t.id === id)?.seats ?? 0), 0);
  const save = () =>
    start(async () => {
      setError(null);
      const out = await changeTable(r.id, picked, force);
      if (out.error) return setError(out.error);
      toast(out.ok ?? "Zapisane", { icon: "check" });
      router.refresh();
      onDone();
    });
  return (
    <div className="space-y-4 pb-2">
      <p className="text-muted">
        <span className="tnum">{r.time}</span>–<span className="tnum">{r.end}</span> · {people(r.guests)} · teraz: {r.tables ? `stolik ${r.tables}` : "bez stolika"}
      </p>
      <TablePicker board={board} state={room?.state ?? null} picked={picked} force={force} onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} />
      <p className={cx("text-sm", seats < r.guests ? "font-semibold text-bad" : "text-muted")}>
        Wybrane miejsca: {seats} na {people(r.guests)} Możesz zaznaczyć dwa stoliki, żeby je połączyć.
      </p>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-fg/[0.05] px-3 py-2">
        <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={force} onChange={(e) => setForce(e.target.checked)} />
        <span>
          <b>Mimo zajętości</b>
        </span>
      </label>
      {error && (
        <p role="alert" className="rounded-2xl bg-bad/10 px-3 py-2.5 font-semibold text-bad">
          {error}
        </p>
      )}
      <button type="button" className="btn btn-lg btn-block" disabled={busy || !picked.length} onClick={save}>
        {busy ? <Dots /> : "Zapisz stolik"}
      </button>
    </div>
  );
}
