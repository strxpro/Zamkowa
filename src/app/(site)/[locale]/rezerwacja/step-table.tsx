"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { joinLabels, misfit } from "@/components/floor/logic";
import { FloorLegend, FloorPlan } from "@/components/floor/plan";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/dict";
import { plural } from "@/lib/dict/reserve";
import { useLive } from "@/lib/use-live";
import { cx, longDate } from "@/lib/util";
import { Bar } from "./bar";
import { GuestStepper } from "./guests";
import type { BookTable, BookingSettings, LiveResponse, VisitResponse } from "./shared";

/** the height kept free under the plan for the bottom bar (the bar, its gap and the gap above it), px */
const BAR_ROOM = 112;
const SPRING = { type: "spring", stiffness: 480, damping: 36 } as const;

/**
 * Step 2 — "Wybierz stolik". Top to bottom, nothing scrolls sideways:
 *   the date (tap to change) and a small stepper for the party size (changing it re-checks at once);
 *   the whole room on one screen: the plan fits the width and the height that is left, free tables
 *   that suit the party stand out, the rest is faded and says why in a bubble when tapped;
 *   "any table", the zone filter (wrapping chips) and the same free tables as a list of big cards —
 *   a tap on a card and a tap on the drawing select the same thing.
 * The bar with the main action lives in the block under the plan, so it can never cover the plan.
 * The plan refreshes every 15 s; today a live line shows how many tables are free right now.
 */
export function StepTable({
  settings,
  tables,
  today,
  guests,
  date,
  time,
  tableId,
  onGuests,
  onPick,
  onLost,
  onNext,
  onBack,
}: {
  settings: BookingSettings;
  tables: BookTable[];
  today: string;
  guests: number;
  date: string;
  time: string;
  tableId: string | null;
  onGuests: (n: number) => void;
  onPick: (id: string | null) => void;
  /** the picked table was taken by somebody else while the guest was looking */
  onLost: () => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const { d, t, locale } = useI18n();
  const r = d.reserve;
  const x = r.table;
  const still = useReducedMotion();
  const [zone, setZone] = useState<string | null>(null);
  const [why, setWhy] = useState<{ id: string; text: string } | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  /** the tallest the plan may be so the whole room (and the bar) fit on the screen */
  const [room, setRoom] = useState<number | undefined>(undefined);

  const { data } = useLive<VisitResponse>(`/api/reservations/states?date=${date}&time=${time}&guests=${guests}`, 15_000);
  // what is taken does not depend on the party size: while the answer for a new size is on its way the plan stays put
  const visit = data && data.date === date && data.time === time ? data : undefined;
  const exact = visit && visit.guests === guests ? visit : undefined;
  const { data: live } = useLive<LiveResponse>(date === today ? "/api/floor/live" : null, 15_000);
  const liveCount = useMemo(() => {
    if (!live) return null;
    const states = Object.values(live.state);
    return { free: states.filter((s) => s === "free" || s === "soon").length, total: states.length };
  }, [live]);

  const zones = settings.floor.zones.filter((z) => tables.some((tb) => tb.zoneId === z.id));
  const zoneOf = (id: string) => settings.floor.zones.find((z) => z.id === id);
  const seatsText = (n: number) => `${n} ${plural(n, r.forms.seats, locale)}`;
  const range = (tb: BookTable) => `${tb.minSeats < tb.seats ? `${tb.minSeats}–${tb.seats}` : tb.seats} ${d.common.unit.guests}`;

  /** free tables that suit the party: the ones that can be picked */
  const fitting = useMemo(() => (visit ? tables.filter((tb) => visit.state[tb.id] === "free" && !misfit(tb, guests)) : []), [visit, tables, guests]);
  const prefer = useMemo(() => fitting.map((tb) => tb.id), [fitting]);
  const listed = fitting.filter((tb) => !zone || tb.zoneId === zone);
  /** a party larger than any table: we push neighbouring tables together ourselves */
  const joined = !fitting.length && !!exact?.joined;
  const full = !!exact && !fitting.length && !joined;
  const selected = joined ? (exact?.suggested ?? []) : tableId ? [tableId] : [];
  const picked = tableId ? tables.find((tb) => tb.id === tableId) : undefined;

  const dimmed = useMemo(() => {
    if (!visit) return [];
    const ok = new Set(joined ? exact?.suggested : prefer);
    return tables.filter((tb) => (zone && tb.zoneId !== zone) || (!ok.has(tb.id) && (joined || visit.state[tb.id] === "free" || visit.state[tb.id] === "soon"))).map((tb) => tb.id);
  }, [visit, exact, joined, prefer, tables, zone]);

  // the room the plan may take: measured once and when the phone is turned, never while the
  // address bar slides away (that changes the height only and would make the plan jump mid-scroll)
  useLayoutEffect(() => {
    let width = 0;
    const measure = () => {
      const el = plot.current;
      if (!el || window.innerWidth === width) return;
      width = window.innerWidth;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const h = window.innerHeight;
      // enough for the plan and the bar under it without scrolling; on a short screen a little
      // more (the tables must stay tappable), but never more than fits between the header and the bar
      setRoom(Math.round(Math.max(h - top - BAR_ROOM, Math.min(h - 218, Math.max(h * 0.54, 340)))));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // somebody booked the table the guest had picked
  useEffect(() => {
    if (tableId && visit && visit.state[tableId] !== "free") onLost();
  }, [tableId, visit, onLost]);
  // the party changed and the picked table no longer suits it
  useEffect(() => {
    if (picked && misfit(picked, guests)) onPick(null);
  }, [picked, guests, onPick]);
  // the explanation of a tap fades by itself
  useEffect(() => {
    if (!why) return;
    const id = setTimeout(() => setWhy(null), 5000);
    return () => clearTimeout(id);
  }, [why]);

  /** after a pick the main action must be on the screen: scroll just enough to show the bar */
  const reveal = () => {
    const over = (bar.current?.getBoundingClientRect().bottom ?? 0) - window.innerHeight + 12;
    if (over > 0) window.scrollBy({ top: over, behavior: still ? "auto" : "smooth" });
  };
  const choose = (id: string) => {
    setWhy(null);
    onPick(id === tableId ? null : id);
    if (id !== tableId) reveal();
  };
  const tap = (id: string) => {
    const tb = tables.find((v) => v.id === id);
    if (!tb || !visit) return;
    const say = (text: string) => setWhy({ id, text });
    if (joined) return say(x.joinedHint);
    const st = visit.state[id] ?? "blocked";
    const vars = { label: tb.label, n: guests, seats: seatsText(tb.seats), min: tb.minSeats, time: visit.freeUntil[id] ?? "" };
    if (st === "taken") return say(fill(x.why.taken, vars));
    if (st === "blocked") return say(fill(x.why.blocked, vars));
    if (st === "soon") return say(fill(visit.freeUntil[id] ? x.why.soon : x.why.soonPlain, vars));
    const bad = misfit(tb, guests);
    if (bad) return say(fill(bad === "small" ? x.why.small : x.why.big, vars));
    choose(id);
  };

  // the bar keeps its words while it slides away
  const cta = picked ? fill(x.cta, { label: picked.label }) : joined ? x.ctaJoined : null;
  const [lastCta, setLastCta] = useState(cta);
  if (cta && cta !== lastCta) setLastCta(cta);

  const glide = still ? { duration: 0 } : SPRING;
  const chip = "relative inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 text-[0.95rem] font-semibold transition-transform duration-150 active:scale-95";

  return (
    <div>
      {/* when (tap to change) + how many */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onBack} aria-label={r.when.change} className={`${chip} bg-fg/10`}>
          <Icon name="calendar" size={17} />
          <span className="tnum">
            {longDate(date, locale, { day: "numeric", month: "short" })} · {time}
          </span>
          <Icon name="edit" size={15} className="opacity-60" />
        </button>
        <GuestStepper
          size="sm"
          value={guests}
          min={1}
          max={settings.reservations.maxGuests}
          label={r.when.guests}
          fewer={r.when.fewer}
          more={r.when.more}
          onChange={(n) => {
            setWhy(null);
            onGuests(n);
          }}
        />
      </div>

      {/* the whole room */}
      <div data-theme="paper" className="card mt-3 p-2.5 sm:p-4">
        <FloorLegend locale={locale} show={["free", "taken"]} faded={joined ? undefined : x.misfit} className="px-1.5 pb-2 pt-0.5" />
        <div ref={plot}>
          {visit ? (
            <FloorPlan floor={settings.floor} tables={tables} state={visit.state} selected={selected} dimmed={dimmed} prefer={prefer} hint={why} onSelect={tap} locale={locale} orient="auto" maxHeight={room} />
          ) : (
            <div className="skeleton w-full rounded-3xl" style={{ height: room ?? 420 }} />
          )}
        </div>
      </div>

      {/* everything else — and the bar, which can rise no higher than this block */}
      <div className="mt-3">
        {liveCount && (
          <p className="mb-3 flex items-center gap-2.5 px-1 text-[0.95rem] font-semibold">
            <span className="dot dot-live text-accent" />
            <span className="tnum">{fill(x.liveNow, liveCount)}</span>
          </p>
        )}

        <div aria-live="polite">
          {joined && exact && (
            <motion.div className="rounded-3xl bg-fg/10 px-4 py-3.5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
              <p className="font-semibold">{fill(x.joined, { n: guests, labels: joinLabels(exact.suggested.map((id) => tables.find((tb) => tb.id === id)?.label ?? ""), r.and) })}</p>
              <p className="mt-1 text-[0.95rem] text-muted">{x.joinedHint}</p>
            </motion.div>
          )}
          {full && (
            <motion.div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-fg/10 px-4 py-3.5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
              <p className="min-w-0 flex-1 basis-48 font-semibold">{fill(x.full, { n: guests })}</p>
              <button type="button" onClick={onBack} className="btn btn-sm">
                {x.fullCta}
              </button>
            </motion.div>
          )}
        </div>

        {visit && !joined && !full && (
          <>
            {/* let the house choose: in the flow, right under the plan */}
            <button
              type="button"
              disabled={!fitting.length}
              onClick={() => {
                onPick(null);
                onNext();
              }}
              className="flex min-h-[4.25rem] w-full items-center gap-3 rounded-3xl bg-fg/10 px-3.5 py-3 text-left transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent">
                <Icon name="sparkle" size={22} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-tight">{x.any}</span>
                <span className="mt-0.5 block text-[0.9rem] leading-snug text-muted">{fill(x.anyHint, { n: guests })}</span>
              </span>
              <Icon name="arrow" size={20} className="shrink-0 opacity-70" />
            </button>

            {/* the same free tables as a list: nobody has to hunt on the drawing */}
            <div className="mt-6 flex items-baseline justify-between gap-3">
              <h2 className="display t-4">{fill(x.listTitle, { n: guests })}</h2>
              <span className="tnum font-semibold text-muted">{listed.length}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={x.allZones}>
              {[{ id: null as string | null, name: x.allZones, accent: "" }, ...zones.map((z) => ({ id: z.id as string | null, name: t(z.name), accent: z.accent }))].map((z) => {
                const on = zone === z.id;
                const empty = !!z.id && !fitting.some((tb) => tb.zoneId === z.id);
                return (
                  <button key={z.id ?? "all"} type="button" aria-pressed={on} onClick={() => setZone(z.id)} className={cx(chip, "!px-3 !text-[0.9rem]", on ? "text-on-accent" : "bg-fg/10 text-fg", empty && !on && "opacity-55")}>
                    {on && <motion.span layoutId="booking-zone" className="absolute inset-0 rounded-full bg-accent" transition={glide} />}
                    {z.accent && <span className="relative size-2.5 shrink-0 rounded-full ring-2 ring-fg/25" style={{ background: `var(--c-${z.accent})` }} />}
                    <span className="relative">{z.name}</span>
                  </button>
                );
              })}
            </div>
            {listed.length ? (
              <ul className="mt-3 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                <AnimatePresence mode="popLayout" initial={false}>
                  {listed.map((tb) => {
                    const on = tb.id === tableId;
                    const z = zoneOf(tb.zoneId);
                    return (
                      <motion.li key={tb.id} layout={!still} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12 } }} transition={glide}>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={`${fill(x.picked, { label: tb.label })}, ${range(tb)}, ${t(z?.name)}`}
                          onClick={() => choose(tb.id)}
                          className={cx("relative flex min-h-16 w-full items-center gap-2.5 rounded-2xl p-2 text-left transition-transform duration-150 active:scale-[0.96]", on ? "text-on-accent" : "bg-fg/10")}
                        >
                          {on && <motion.span layoutId="booking-pick" className="absolute inset-0 rounded-2xl bg-accent" transition={glide} />}
                          <span className={cx("display tnum relative grid size-12 shrink-0 place-items-center rounded-xl text-[1.7rem] leading-none", on ? "bg-on-accent/20" : "bg-fg/10")}>{tb.label}</span>
                          <span className="relative min-w-0 flex-1 leading-tight">
                            <span className="tnum block font-semibold">{range(tb)}</span>
                            <span className="mt-1 block truncate text-[0.9rem] opacity-80">{t(z?.name)}</span>
                          </span>
                        </button>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            ) : (
              <p className="mt-3 rounded-2xl bg-fg/10 px-4 py-3.5 text-muted">{fill(x.zoneEmpty, { n: guests })}</p>
            )}
          </>
        )}

        {/* the honest note: always there */}
        <div className="mt-6 rounded-2xl border border-line px-4 py-3.5">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="clock" size={18} className="text-accent" /> {x.note.title}
          </p>
          <p className="mt-1.5 text-[0.95rem] leading-relaxed text-muted">
            {x.note.live} {settings.reservations.delayMin > 0 ? fill(x.note.delay, { min: settings.reservations.delayMin }) : x.note.delayNone} {x.note.hold}
          </p>
        </div>

        <Bar ref={bar} show={!!cta}>
          <button type="button" className="btn btn-lg btn-block" onClick={onNext}>
            {cta ?? lastCta} <Icon name="arrow" size={20} />
          </button>
        </Bar>
      </div>
    </div>
  );
}
