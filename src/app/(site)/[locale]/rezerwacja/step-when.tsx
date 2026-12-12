"use client";
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Mascot } from "@/components/site/mascot";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/dict";
import { hoursOn } from "@/lib/hours";
import { useLive } from "@/lib/use-live";
import { addDays, cx, longDate, prettyPhone, telHref, toMin } from "@/lib/util";
import { Bar } from "./bar";
import { GuestStepper } from "./guests";
import type { BookingSettings, DaysResponse, SlotsResponse } from "./shared";

/** up to this many free tables a time counts as "last tables" */
const FEW = 2;
/** up to this many bookable times a day counts as "last free times" */
const FEW_TIMES = 3;

const SPRING = { type: "spring", stiffness: 480, damping: 36 } as const;

const monthOf = (date: string) => date.slice(0, 7);
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}
/** The days of a month in rows that start on Monday (null = an empty cell); at least five rows so most months are equally tall. */
function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length < 35 || cells.length % 7) cells.push(null);
  return cells;
}

type DayMark = "open" | "few" | "full" | "closed";

/**
 * Step 1 — "Kiedy i ile osób": a month calendar with big days (closed days are crossed out, days
 * that are full for this party are greyed, the chosen day is one highlight that glides between
 * the cells), then that day's times in groups, coloured by how much room is left, then the party
 * size. Nothing scrolls sideways; a swipe on the calendar turns the month. Days and times come
 * from the server and refresh by themselves.
 */
export function StepWhen({
  settings,
  today,
  guests,
  date,
  time,
  pristine,
  onGuests,
  onDate,
  onTime,
  onNext,
}: {
  settings: BookingSettings;
  today: string;
  guests: number;
  date: string;
  time: string | null;
  /** the guest has not chosen a day yet: we may move the default to the first day that still has room */
  pristine: boolean;
  onGuests: (n: number) => void;
  onDate: (date: string, auto?: boolean) => void;
  onTime: (time: string | null) => void;
  onNext: () => void;
}) {
  const { d, t, locale } = useI18n();
  const w = d.reserve.when;
  const cfg = settings.reservations;
  const still = useReducedMotion();
  const last = useMemo(() => addDays(today, cfg.maxDaysAhead), [today, cfg.maxDaysAhead]);
  const [month, setMonth] = useState(() => monthOf(date));
  const [dir, setDir] = useState(1);

  /* ── days ── */
  const { data: cal } = useLive<DaysResponse>(`/api/reservations/days?guests=${guests}`, 60_000);
  const room = useMemo(() => new Map((cal?.days ?? []).map((x) => [x.date, x])), [cal]);
  const mark = (day: string): DayMark => {
    if (hoursOn(settings, day).closed) return "closed";
    const x = room.get(day);
    if (!x) return "open";
    return x.free === 0 ? "full" : x.free <= FEW_TIMES ? "few" : "open";
  };
  const special = (day: string) => settings.specialDays.find((s) => s.date === day && !hoursOn(settings, day).closed);

  // nothing left on the day we proposed (it is late, or it is full): propose the first day that has room
  useEffect(() => {
    if (!pristine || time || !cal || cal.guests !== guests) return;
    if ((room.get(date)?.free ?? 0) > 0) return;
    const next = cal.days.find((x) => !x.closed && x.free > 0);
    if (!next || next.date === date) return;
    onDate(next.date, true);
    setMonth(monthOf(next.date));
  }, [pristine, time, cal, guests, room, date, onDate]);

  const firstMonth = monthOf(today);
  const lastMonth = monthOf(last);
  const turn = (by: 1 | -1) => {
    const next = shiftMonth(month, by);
    if (next < firstMonth || next > lastMonth) return;
    setDir(by);
    setMonth(next);
  };
  const pick = (day: string) => {
    if (monthOf(day) !== month) {
      setDir(monthOf(day) > month ? 1 : -1);
      setMonth(monthOf(day));
    }
    if (day !== date) onDate(day);
  };
  const swipe = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) < 48 || Math.abs(info.offset.x) < Math.abs(info.offset.y) * 1.5) return;
    turn(info.offset.x < 0 ? 1 : -1);
  };

  const cells = useMemo(() => monthCells(month), [month]);
  const inMonth = cells.filter((day): day is string => !!day && day >= today && day <= last);
  const legend = {
    few: inMonth.some((day) => mark(day) === "few"),
    full: inMonth.some((day) => mark(day) === "full"),
    closed: inMonth.some((day) => mark(day) === "closed"),
    special: inMonth.some((day) => !!special(day)),
  };
  const note = special(date);

  /* ── times ── */
  const { data, loading } = useLive<SlotsResponse>(`/api/reservations/slots?date=${date}&guests=${guests}`, 30_000);
  const fresh = data && data.date === date && data.guests === guests ? data : undefined;
  // while the answer for another party size is on its way, the times of the same day stay where they are
  const slots = fresh ?? (data && data.date === date ? data : undefined);

  // the chosen time filled up (or the party grew): let go of it
  useEffect(() => {
    if (time && fresh && !fresh.slots.some((s) => s.time === time && s.free > 0)) onTime(null);
  }, [time, fresh, onTime]);

  const parts = useMemo(() => {
    const list = slots?.slots ?? [];
    return [
      { key: "noon", label: w.parts.noon, slots: list.filter((s) => toMin(s.time) < 15 * 60) },
      { key: "afternoon", label: w.parts.afternoon, slots: list.filter((s) => toMin(s.time) >= 15 * 60 && toMin(s.time) < 18 * 60) },
      { key: "evening", label: w.parts.evening, slots: list.filter((s) => toMin(s.time) >= 18 * 60) },
    ].filter((p) => p.slots.length);
  }, [slots, w]);

  const glide = still ? { duration: 0 } : SPRING;
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map((i) => d.common.days.short[i]);

  return (
    <div>
      <div data-theme="paper" className="card p-3 min-[360px]:p-4 sm:p-7">
        {/* ── day ── */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 className="display t-4">{w.day}</h2>
          <div className="flex gap-1.5">
            {[today, addDays(today, 1)].map((day, i) => {
              const on = day === date;
              const shut = mark(day) === "closed";
              return (
                <button
                  key={day}
                  type="button"
                  disabled={shut}
                  aria-pressed={on}
                  onClick={() => pick(day)}
                  className={cx("relative inline-flex min-h-11 items-center rounded-full px-4 text-[0.95rem] font-semibold transition-transform duration-150 active:scale-95", on ? "text-on-accent" : shut ? "text-fg/35 line-through" : "bg-fg/8 text-fg")}
                >
                  {on && <motion.span layoutId="booking-quick" className="absolute inset-0 rounded-full bg-accent" transition={glide} />}
                  <span className="relative first-letter:uppercase">{i === 0 ? d.common.open.today : d.common.open.tomorrow}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <button type="button" onClick={() => turn(-1)} disabled={month <= firstMonth} aria-label={w.prevMonth} className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/8 transition-transform duration-150 active:scale-90 disabled:opacity-30">
            <Icon name="chevron" size={18} className="rotate-180" />
          </button>
          <div className="relative h-7 min-w-0 flex-1 overflow-hidden text-center" aria-live="polite">
            <AnimatePresence mode="popLayout" initial={false} custom={dir}>
              <motion.p
                key={month}
                custom={dir}
                className="display text-[1.3rem] leading-7 first-letter:uppercase"
                variants={{ in: (v: number) => (still ? { opacity: 0 } : { y: v * 18, opacity: 0 }), on: { y: 0, opacity: 1 }, out: (v: number) => (still ? { opacity: 0 } : { y: v * -18, opacity: 0 }) }}
                initial="in"
                animate="on"
                exit="out"
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              >
                {longDate(`${month}-01`, locale, { month: "long", year: "numeric" })}
              </motion.p>
            </AnimatePresence>
          </div>
          <button type="button" onClick={() => turn(1)} disabled={month >= lastMonth} aria-label={w.nextMonth} className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/8 transition-transform duration-150 active:scale-90 disabled:opacity-30">
            <Icon name="chevron" size={18} />
          </button>
        </div>

        <div className="mt-2 grid grid-cols-7 text-center text-[0.8rem] font-semibold text-muted" aria-hidden="true">
          {weekdays.map((name) => (
            <span key={name} className="py-1">
              {name}
            </span>
          ))}
        </div>
        <div className="relative overflow-hidden" style={{ touchAction: "pan-y" }}>
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div
              key={month}
              custom={dir}
              className="grid grid-cols-7"
              variants={{ in: (v: number) => (still ? { opacity: 0 } : { x: v * 56, opacity: 0 }), on: { x: 0, opacity: 1 }, out: (v: number) => (still ? { opacity: 0 } : { x: v * -56, opacity: 0 }) }}
              initial="in"
              animate="on"
              exit="out"
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              onPanEnd={swipe}
            >
              {cells.map((day, i) => {
                if (!day) return <span key={`blank-${i}`} className="h-12" />;
                const out = day < today || day > last;
                const m = out ? "open" : mark(day);
                const off = out || m === "closed";
                const on = day === date;
                const sp = !out && !!special(day);
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={off}
                    aria-pressed={on}
                    aria-current={day === today ? "date" : undefined}
                    aria-label={`${longDate(day, locale)}${m === "closed" ? ` — ${w.closed}` : m === "full" ? ` — ${w.dayFull}` : m === "few" ? ` — ${w.dayFew}` : ""}`}
                    onClick={() => pick(day)}
                    className={cx("relative grid h-12 place-items-center rounded-2xl outline-none focus-visible:outline-2 focus-visible:outline-accent", !off && "transition-transform duration-150 active:scale-90")}
                  >
                    {!off && !on && <span className={cx("absolute inset-0.5 rounded-[0.9rem] bg-fg/6", day === today && "shadow-[inset_0_0_0_2px_var(--accent)]")} />}
                    {on && <motion.span layoutId="booking-day" className="absolute inset-0.5 rounded-[0.9rem] bg-accent" transition={glide} />}
                    <span className={cx("tnum relative text-[1.08rem] font-semibold leading-none", on ? "text-on-accent" : off ? "text-fg/30" : m === "full" ? "text-fg/45" : "text-fg", m === "closed" && "line-through decoration-2")}>{Number(day.slice(8))}</span>
                    {(m === "few" || m === "full") && <span className={cx("absolute bottom-[0.42rem] left-1/2 size-1.5 -translate-x-1/2 rounded-full", on ? "bg-on-accent" : m === "few" ? "bg-warn" : "bg-fg/30")} />}
                    {sp && <span className={cx("absolute right-1.5 top-1.5 size-1.5 rounded-full", on ? "bg-on-accent" : "bg-accent-2")} />}
                  </button>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </div>
        {(legend.few || legend.full || legend.closed || legend.special) && (
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            {legend.few && (
              <li className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-warn" /> {w.dayFew}
              </li>
            )}
            {legend.full && (
              <li className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-fg/30" /> {w.dayFull}
              </li>
            )}
            {legend.closed && (
              <li className="inline-flex items-center gap-1.5">
                <span className="tnum font-semibold text-fg/40 line-through decoration-2">12</span> {w.closed}
              </li>
            )}
            {legend.special && (
              <li className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-accent-2" /> {w.special}
              </li>
            )}
          </ul>
        )}

        <hr className="hairline my-5" />

        {/* ── time ── */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="display t-4">{w.time}</h2>
          <div className="relative overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p key={date} className="font-semibold first-letter:uppercase" initial={still ? { opacity: 0 } : { y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={still ? { opacity: 0 } : { y: -14, opacity: 0 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}>
                {longDate(date, locale, { weekday: "long", day: "numeric", month: "long" })}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
        {note && (
          <p className="mt-1.5 flex items-center gap-2 text-sm text-muted">
            <span className="size-2 shrink-0 rounded-full bg-accent-2" />
            {t(note.note) || w.special}
          </p>
        )}
        {slots && !slots.closed && slots.from && slots.to && <p className="mt-1 text-sm text-muted">{fill(w.hours, { from: slots.from, to: slots.to })}</p>}

        {!slots ? (
          <div className="mt-4 grid grid-cols-3 gap-2 min-[360px]:grid-cols-4 sm:grid-cols-6" aria-busy={loading}>
            {Array.from({ length: Math.max(8, data?.slots.length ?? 12) }, (_, i) => (
              <span key={i} className="skeleton h-12 rounded-xl" />
            ))}
          </div>
        ) : !parts.length ? (
          <div className="mt-4 flex items-center gap-4 rounded-2xl bg-fg/6 p-4">
            <div className="w-20 shrink-0">
              <Mascot mood={slots.closed ? "sleep" : "shy"} follow={false} />
            </div>
            <div className="min-w-0">
              <p className="font-semibold">{slots.closed ? w.noneClosed : w.none}</p>
              {!slots.closed && (
                <a href={telHref(settings.phone)} className="btn btn-sm mt-3 max-w-full !whitespace-normal text-left">
                  <Icon name="phone" size={16} /> {w.noneCta}
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className={cx("transition-opacity duration-200", !fresh && "opacity-60")}>
            {parts.map((part) => (
              <div key={part.key} className="mt-4">
                <p className="eyebrow text-muted">{part.label}</p>
                <div className="mt-2 grid grid-cols-3 gap-2 min-[360px]:grid-cols-4 sm:grid-cols-6">
                  {part.slots.map((s) => {
                    const on = s.time === time;
                    const full = s.free === 0;
                    return (
                      <button
                        key={s.time}
                        type="button"
                        disabled={full}
                        aria-pressed={on}
                        aria-label={`${s.time} — ${full ? w.legend.full : s.free <= FEW ? w.legend.few : w.legend.many}`}
                        onClick={() => onTime(s.time)}
                        className={cx("tnum relative h-12 rounded-xl text-[1rem] font-semibold", !full && "transition-transform duration-150 active:scale-95", on ? "text-on-accent" : full ? "text-fg/40 line-through" : "bg-fg/6")}
                      >
                        {on && <motion.span layoutId="booking-time" className="absolute inset-0 rounded-xl bg-accent" transition={glide} />}
                        <span className="relative z-10 inline-flex items-center gap-1.5">
                          <span className={`size-1.5 rounded-full ${on ? "bg-on-accent" : full ? "bg-fg/25" : s.free <= FEW ? "bg-warn" : "bg-ok"}`} />
                          {s.time}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <li className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-ok" /> {w.legend.many}
              </li>
              <li className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-warn" /> {w.legend.few}
              </li>
              <li className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-fg/25" /> {w.legend.full}
              </li>
            </ul>
          </div>
        )}

        <hr className="hairline my-5" />

        {/* ── party size ── */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <h2 className="display t-4">{w.guests}</h2>
            {guests >= cfg.maxGuests && (
              <a href={telHref(settings.phone)} className="mt-1 block text-sm font-semibold text-accent underline underline-offset-4">
                {w.bigGroup}
              </a>
            )}
          </div>
          <GuestStepper value={guests} onChange={onGuests} min={1} max={cfg.maxGuests} label={w.guests} fewer={w.fewer} more={w.more} />
        </div>
      </div>

      <p className="mt-4 text-center text-sm text-muted">
        <a href={telHref(settings.phone)} className="inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-4 hover:underline">
          <Icon name="phone" size={16} /> {prettyPhone(settings.phone)}
        </a>
      </p>

      <Bar>
        <button type="button" className="btn btn-lg btn-block" disabled={!time} onClick={onNext}>
          {time ? (
            <>
              {w.cta} <Icon name="arrow" size={20} />
            </>
          ) : (
            w.pick
          )}
        </button>
      </Bar>
    </div>
  );
}
