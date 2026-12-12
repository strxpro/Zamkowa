"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { joinLabels, misfit } from "@/components/floor/logic";
import { FloorLegend, FloorPlan } from "@/components/floor/plan";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/dict";
import { plural } from "@/lib/dict/reserve";
import { useLive } from "@/lib/use-live";
import { Bar } from "./bar";
import { shortDate, type BookTable, type BookingSettings, type LiveResponse, type VisitResponse } from "./shared";

/**
 * Step 2 — "Wybierz stolik": the floor plan for the chosen date and time. Free tables that suit
 * the party can be tapped; the others are faded and say why when tapped. "Dowolny stolik" lets us
 * choose. Parties larger than any table get the set of neighbouring tables we will join.
 * The plan refreshes every 15 s; today a live strip shows how many tables are free right now.
 */
export function StepTable({
  settings,
  tables,
  today,
  guests,
  date,
  time,
  tableId,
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
  onPick: (id: string | null) => void;
  /** the picked table was taken by somebody else while the guest was looking */
  onLost: () => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const { d, t, locale } = useI18n();
  const r = d.reserve;
  const x = r.table;
  const [zone, setZone] = useState<string | null>(null);
  const [why, setWhy] = useState<string | null>(null);

  const { data } = useLive<VisitResponse>(`/api/reservations/states?date=${date}&time=${time}&guests=${guests}`, 15_000);
  const visit = data && data.date === date && data.time === time && data.guests === guests ? data : undefined;
  const { data: live } = useLive<LiveResponse>(date === today ? "/api/floor/live" : null, 15_000);
  const liveCount = useMemo(() => {
    if (!live) return null;
    const states = Object.values(live.state);
    return { free: states.filter((s) => s === "free" || s === "soon").length, total: states.length };
  }, [live]);

  const zones = settings.floor.zones.filter((z) => tables.some((tb) => tb.zoneId === z.id));
  const joined = !!visit?.joined;
  const selected = joined ? (visit?.suggested ?? []) : tableId ? [tableId] : [];
  const picked = tableId ? tables.find((tb) => tb.id === tableId) : undefined;
  const anyFree = !!visit && visit.suggested.length > 0;
  const seatsText = (n: number) => `${n} ${plural(n, r.forms.seats, locale)}`;

  const dimmed = useMemo(() => tables.filter((tb) => (zone && tb.zoneId !== zone) || (!joined && misfit(tb, guests)) || (joined && !visit?.suggested.includes(tb.id))).map((tb) => tb.id), [tables, zone, guests, joined, visit]);

  // somebody booked the table the guest had picked
  useEffect(() => {
    if (tableId && visit && visit.state[tableId] !== "free") onLost();
  }, [tableId, visit, onLost]);

  // the explanation of a tap fades by itself
  useEffect(() => {
    if (!why) return;
    const id = setTimeout(() => setWhy(null), 6000);
    return () => clearTimeout(id);
  }, [why]);

  const tap = (id: string) => {
    const tb = tables.find((v) => v.id === id);
    if (!tb || !visit) return;
    if (joined) return setWhy(x.joinedHint);
    const st = visit.state[id] ?? "blocked";
    const vars = { label: tb.label, n: guests, seats: seatsText(tb.seats), min: tb.minSeats, time: visit.freeUntil[id] ?? "" };
    if (st === "taken") return setWhy(fill(x.why.taken, vars));
    if (st === "blocked") return setWhy(fill(x.why.blocked, vars));
    if (st === "soon") return setWhy(fill(visit.freeUntil[id] ? x.why.soon : x.why.soonPlain, vars));
    const bad = misfit(tb, guests);
    if (bad) return setWhy(fill(bad === "small" ? x.why.small : x.why.big, vars));
    setWhy(null);
    onPick(id === tableId ? null : id);
  };

  return (
    <div>
      {liveCount && (
        <p className="mb-4 inline-flex items-center gap-2.5 rounded-full bg-fg/10 py-2 pl-3.5 pr-4 text-[0.95rem] font-semibold">
          <span className="dot dot-live text-accent" />
          <span className="tnum">{fill(x.liveNow, liveCount)}</span>
        </p>
      )}

      {/* zone filter */}
      <div className="no-scrollbar -mx-[var(--pad)] flex gap-2 overflow-x-auto px-[var(--pad)] pb-1">
        {[{ id: null as string | null, name: x.allZones, accent: "" }, ...zones.map((z) => ({ id: z.id as string | null, name: t(z.name), accent: z.accent }))].map((z) => {
          const on = zone === z.id;
          return (
            <button key={z.id ?? "all"} type="button" aria-pressed={on} onClick={() => setZone(z.id)} className={`relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[0.95rem] font-semibold transition-colors ${on ? "text-on-accent" : "bg-fg/10 text-fg"}`}>
              {on && <motion.span layoutId="booking-zone" className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              {z.accent && <span className="relative z-10 size-2.5 rounded-full ring-2 ring-fg/25" style={{ background: `var(--c-${z.accent})` }} />}
              <span className="relative z-10 whitespace-nowrap">{z.name}</span>
            </button>
          );
        })}
      </div>

      {/* the plan */}
      <div className="card mt-3 p-2.5 sm:p-5">
        <p className="eyebrow px-1.5 pb-2 pt-1 text-muted">{fill(x.forVisit, { date: shortDate(date, locale), time })}</p>
        {visit ? (
          <FloorPlan floor={settings.floor} tables={tables} state={visit.state} selected={selected} dimmed={dimmed} onSelect={tap} locale={locale} orient="auto" />
        ) : (
          <div className="skeleton aspect-[4/5] w-full rounded-3xl sm:aspect-[25/16]" />
        )}
        <FloorLegend locale={locale} className="px-1.5 pb-1 pt-3" />
      </div>

      {/* what a tap meant / what is chosen */}
      <div className="mt-3 min-h-[4.25rem]" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {joined && visit ? (
            <motion.div key="joined" className="rounded-2xl bg-fg/10 px-4 py-3" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22 }}>
              <p className="font-semibold">{fill(x.joined, { n: guests, labels: joinLabels(visit.suggested.map((id) => tables.find((tb) => tb.id === id)?.label ?? ""), r.and) })}</p>
              <p className="text-sm text-muted">{x.joinedHint}</p>
            </motion.div>
          ) : picked ? (
            <motion.div key={`picked-${picked.id}`} className="flex items-center gap-3 rounded-2xl bg-fg/10 py-2.5 pl-4 pr-2.5" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 28 }}>
              <span className="display tnum grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-2xl text-on-accent">{picked.label}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{fill(x.picked, { label: picked.label })}</p>
                <p className="truncate text-sm text-muted">{fill(x.pickedHint, { zone: t(settings.floor.zones.find((z) => z.id === picked.zoneId)?.name), seats: seatsText(picked.seats) })}</p>
              </div>
              <button type="button" onClick={() => onPick(null)} aria-label={d.common.cta.cancel} className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/10 transition active:scale-90">
                <Icon name="x" size={18} />
              </button>
            </motion.div>
          ) : visit && !anyFree ? (
            <motion.div key="full" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-fg/10 px-4 py-3" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
              <p className="font-semibold">{fill(x.full, { n: guests })}</p>
              <button type="button" onClick={onBack} className="btn btn-sm">
                {x.fullCta}
              </button>
            </motion.div>
          ) : (
            <motion.p key="tap" className="flex items-center gap-3 px-1 py-3 text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <Icon name="table" size={20} className="shrink-0" />
              {x.tap}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* the honest note: always visible */}
      <div className="mt-3 rounded-2xl border border-line px-4 py-3.5">
        <p className="flex items-center gap-2 font-semibold">
          <Icon name="clock" size={18} className="text-accent" /> {x.note.title}
        </p>
        <p className="mt-1.5 text-[0.95rem] leading-relaxed text-muted">
          {x.note.live} {settings.reservations.delayMin > 0 ? fill(x.note.delay, { min: settings.reservations.delayMin }) : x.note.delayNone} {x.note.hold}
        </p>
      </div>

      <Bar
        above={
          <AnimatePresence>
            {why && (
              <motion.p key={why} role="status" className="mb-2 flex items-start gap-3 rounded-3xl bg-fg px-4 py-3 font-semibold text-bg shadow-xl" initial={{ opacity: 0, y: 12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ type: "spring", stiffness: 480, damping: 32 }}>
                <Icon name="info" size={20} className="mt-0.5 shrink-0" />
                {why}
              </motion.p>
            )}
          </AnimatePresence>
        }
      >
        {joined ? (
          <button type="button" className="btn btn-lg btn-block" onClick={onNext}>
            {x.ctaJoined} <Icon name="arrow" size={20} />
          </button>
        ) : picked ? (
          <button type="button" className="btn btn-lg btn-block" onClick={onNext}>
            {fill(x.cta, { label: picked.label })} <Icon name="arrow" size={20} />
          </button>
        ) : (
          <button type="button" className="btn btn-lg btn-block !h-auto !whitespace-normal text-center leading-tight" disabled={!anyFree} onClick={onNext}>
            <Icon name="sparkle" size={20} className="shrink-0" /> {x.any}
          </button>
        )}
      </Bar>
    </div>
  );
}
