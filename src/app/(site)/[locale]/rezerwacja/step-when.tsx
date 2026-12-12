"use client";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef } from "react";
import { useI18n } from "@/components/i18n";
import { Mascot } from "@/components/site/mascot";
import { Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/dict";
import { hoursOn } from "@/lib/hours";
import { useLive } from "@/lib/use-live";
import { addDays, longDate, prettyPhone, telHref, toMin } from "@/lib/util";
import { Bar } from "./bar";
import type { BookingSettings, SlotsResponse } from "./shared";

/** up to this many free tables a time counts as "last tables" */
const FEW = 2;

/**
 * Step 1 — "Kiedy i ile osób": party size, a horizontal strip of days (closed days cannot be
 * picked, days with special hours carry a dot), then the times of that day coloured by how much
 * room is left. The times come from the server and refresh every 30 s.
 */
export function StepWhen({
  settings,
  today,
  guests,
  date,
  time,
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
  onGuests: (n: number) => void;
  onDate: (date: string) => void;
  onTime: (time: string | null) => void;
  onNext: () => void;
}) {
  const { d, t, locale } = useI18n();
  const w = d.reserve.when;
  const cfg = settings.reservations;
  const strip = useRef<HTMLDivElement>(null);

  const days = useMemo(
    () =>
      Array.from({ length: cfg.maxDaysAhead + 1 }, (_, i) => {
        const day = addDays(today, i);
        const hours = hoursOn(settings, day);
        const special = settings.specialDays.find((s) => s.date === day);
        return {
          date: day,
          closed: hours.closed,
          special: !!special && !hours.closed,
          note: special?.note,
          name: i === 0 ? d.common.open.today : i === 1 ? d.common.open.tomorrow : d.common.days.short[new Date(`${day}T12:00:00Z`).getUTCDay()],
          number: Number(day.slice(8)),
          month: longDate(day, locale, { month: "short" }).replace(".", ""),
        };
      }),
    [cfg.maxDaysAhead, today, settings, d, locale],
  );
  const chosen = days.find((x) => x.date === date);

  // keep the chosen day in view (a day far ahead that was picked before going back)
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, []);

  const { data, loading } = useLive<SlotsResponse>(`/api/reservations/slots?date=${date}&guests=${guests}`, 30_000);
  const slots = data && data.date === date && data.guests === guests ? data : undefined;

  // the chosen time filled up (or the party grew): let go of it
  useEffect(() => {
    if (time && slots && !slots.slots.some((s) => s.time === time && s.free > 0)) onTime(null);
  }, [time, slots, onTime]);

  const parts = useMemo(() => {
    const list = slots?.slots ?? [];
    return [
      { key: "noon", label: w.parts.noon, slots: list.filter((s) => toMin(s.time) < 15 * 60) },
      { key: "afternoon", label: w.parts.afternoon, slots: list.filter((s) => toMin(s.time) >= 15 * 60 && toMin(s.time) < 18 * 60) },
      { key: "evening", label: w.parts.evening, slots: list.filter((s) => toMin(s.time) >= 18 * 60) },
    ].filter((p) => p.slots.length);
  }, [slots, w]);

  const scrollDays = (dir: number) => strip.current?.scrollBy({ left: dir * 280, behavior: "smooth" });

  return (
    <div>
      <div data-theme="paper" className="card p-4 sm:p-7">
        {/* party size */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="display t-4">{w.guests}</p>
            {guests >= cfg.maxGuests && (
              <a href={telHref(settings.phone)} className="mt-1 block text-sm font-semibold text-accent underline underline-offset-4">
                {w.bigGroup}
              </a>
            )}
          </div>
          <Stepper value={guests} onChange={onGuests} min={1} max={cfg.maxGuests} />
        </div>

        <hr className="hairline my-5" />

        {/* day */}
        <div className="flex items-center justify-between gap-3">
          <p className="display t-4">{w.day}</p>
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-muted first-letter:uppercase">{longDate(date, locale, { weekday: "long", day: "numeric", month: "long" })}</p>
            <div className="hidden gap-1 sm:flex">
              <button type="button" onClick={() => scrollDays(-1)} aria-label="←" className="grid size-9 place-items-center rounded-full bg-fg/8 transition hover:bg-fg/15">
                <Icon name="chevron" size={16} className="rotate-180" />
              </button>
              <button type="button" onClick={() => scrollDays(1)} aria-label="→" className="grid size-9 place-items-center rounded-full bg-fg/8 transition hover:bg-fg/15">
                <Icon name="chevron" size={16} />
              </button>
            </div>
          </div>
        </div>
        <div ref={strip} className="no-scrollbar -mx-4 mt-3 flex snap-x gap-2 overflow-x-auto scroll-px-4 px-4 pb-1 sm:-mx-7 sm:scroll-px-7 sm:px-7">
          {days.map((day) => {
            const on = day.date === date;
            return (
              <button
                key={day.date}
                type="button"
                disabled={day.closed}
                aria-pressed={on}
                aria-label={`${longDate(day.date, locale)}${day.closed ? ` — ${w.closed}` : ""}`}
                onClick={() => onDate(day.date)}
                className={`relative grid h-[5.6rem] w-[4.3rem] shrink-0 snap-start place-items-center rounded-[1.25rem] transition-colors ${on ? "text-on-accent" : day.closed ? "text-fg/35" : "bg-fg/6 text-fg hover:bg-fg/10"}`}
              >
                {on && <motion.span layoutId="booking-day" className="absolute inset-0 rounded-[1.25rem] bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative z-10 flex flex-col items-center leading-none">
                  <span className="text-[0.72rem] font-semibold">{day.name}</span>
                  <span className={`display mt-1.5 text-[1.9rem] ${day.closed ? "line-through decoration-2" : ""}`}>{day.number}</span>
                  <span className="mt-1 text-[0.72rem] opacity-75">{day.closed ? w.closed : day.month}</span>
                </span>
                {day.special && <span className={`absolute right-2 top-2 size-2 rounded-full ${on ? "bg-on-accent" : "bg-accent-2"}`} />}
              </button>
            );
          })}
        </div>
        {chosen?.special && (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted">
            <span className="size-2 shrink-0 rounded-full bg-accent-2" />
            {t(chosen.note) || w.special}
          </p>
        )}

        <hr className="hairline my-5" />

        {/* time */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="display t-4">{w.time}</p>
          {slots && !slots.closed && slots.from && slots.to && <p className="text-sm text-muted">{fill(w.hours, { from: slots.from, to: slots.to })}</p>}
        </div>

        {!slots ? (
          <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6" aria-busy={loading}>
            {Array.from({ length: 8 }, (_, i) => (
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
          <>
            {parts.map((part) => (
              <div key={part.key} className="mt-4">
                <p className="eyebrow text-muted">{part.label}</p>
                <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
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
                        className={`tnum relative h-12 rounded-xl text-[1rem] font-semibold transition-colors ${on ? "text-on-accent" : full ? "text-fg/40 line-through" : "bg-fg/6 hover:bg-fg/12"}`}
                      >
                        {on && <motion.span layoutId="booking-time" className="absolute inset-0 rounded-xl bg-accent" transition={{ type: "spring", stiffness: 460, damping: 34 }} />}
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
          </>
        )}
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
