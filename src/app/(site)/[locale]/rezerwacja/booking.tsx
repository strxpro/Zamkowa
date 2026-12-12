"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Mark } from "@/components/ui/mark";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/dict";
import { plural } from "@/lib/dict/reserve";
import { hoursOn } from "@/lib/hours";
import { addDays, local, prettyPhone, telHref } from "@/lib/util";
import { Done } from "./done";
import { shortDate, type Booked, type BookTable, type BookingSettings, type Details } from "./shared";
import { StepDetails } from "./step-details";
import { StepTable } from "./step-table";
import { StepWhen } from "./step-when";

/** every step has its own colour world */
const themes = { 1: "wine", 2: "plum", 3: "cream", 4: "forest" } as const;
type Step = keyof typeof themes;
type Theme = (typeof themes)[Step];

/**
 * Booking in three short steps on one screen — when + how many → a table on the live floor plan →
 * contact details — then a confirmation. Nothing reloads: the steps slide, the title swaps, the
 * next step's wall fades in over the last one, the progress pill stretches (transform and opacity
 * only, so it stays smooth on an old phone). Availability always comes from the server
 * (/api/reservations/days, /slots, /states); if a table goes while the guest is typing, creating
 * the booking answers with a code and the guest lands back on the plan with a friendly explanation.
 */
export function Booking({ settings, tables }: { settings: BookingSettings; tables: BookTable[] }) {
  const { d, locale } = useI18n();
  const r = d.reserve;
  const cfg = settings.reservations;
  const still = useReducedMotion();
  const today = useMemo(() => local().date, []);
  const firstOpen = useMemo(() => {
    for (let i = 0; i <= cfg.maxDaysAhead; i++) if (!hoursOn(settings, addDays(today, i)).closed) return addDays(today, i);
    return today;
  }, [settings, today, cfg.maxDaysAhead]);

  const [step, setStep] = useState<Step>(1);
  const [dir, setDir] = useState(1);
  /** the wall of the step before stays underneath while the new one fades in over it */
  const [wall, setWall] = useState<{ under: Theme; over: Theme; n: number }>({ under: themes[1], over: themes[1], n: 0 });
  const [guests, setGuests] = useState(2);
  const [date, setDate] = useState(firstOpen);
  /** false once the guest has chosen a day himself */
  const [pristine, setPristine] = useState(true);
  const [time, setTime] = useState<string | null>(null);
  /** the time the guest had last: when it goes (another day, a table taken) the hour | minute boxes stay near it */
  const [wish, setWish] = useState<string | null>(null);
  /** the table the guest picked; null = "choose for me" (or a joined set for a big party) */
  const [tableId, setTableId] = useState<string | null>(null);
  const [details, setDetails] = useState<Details>({ name: "", phone: "", email: "", occasion: "", note: "" });
  const [booked, setBooked] = useState<Booked | null>(null);
  /** a friendly line shown on top of the step the guest was sent back to */
  const [notice, setNotice] = useState<string | null>(null);
  const top = useRef<HTMLElement>(null);

  const go = useCallback(
    (next: Step, why: string | null = null) => {
      setDir(next > step ? 1 : -1);
      setStep(next);
      setWall((w) => (w.over === themes[next] ? w : { under: w.over, over: themes[next], n: w.n + 1 }));
      setNotice(why);
      // bring the title back into view when the guest scrolled down the previous step
      requestAnimationFrame(() => {
        const el = top.current;
        if (el && el.getBoundingClientRect().top < -8) el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
      });
    },
    [step, still],
  );

  const pickDate = useCallback((v: string, auto?: boolean) => {
    setDate(v);
    setTime(null);
    setTableId(null);
    if (!auto) {
      setPristine(false);
      setNotice(null);
    }
  }, []);
  // `auto`: step 1 changed the time itself (first load, a time that filled up) — a notice stays on screen
  const pickTime = useCallback((v: string | null, auto?: boolean) => {
    setTime(v);
    setTableId(null);
    if (v) setWish(v);
    if (v && !auto) setNotice(null);
  }, []);
  const pickTable = useCallback((id: string | null) => {
    setTableId(id);
    if (id) setNotice(null);
  }, []);
  const lostTable = useCallback(() => {
    setTableId(null);
    setNotice(r.errors.taken);
  }, [r.errors.taken]);

  if (!cfg.enabled) {
    return (
      <section data-theme="plum" className="section page-top min-h-[80dvh]">
        <div className="wrap-narrow flex flex-col items-center text-center">
          <div className="w-36">
            <Mark mood="wave" />
          </div>
          <p className="eyebrow mt-6 text-muted">{r.eyebrow}</p>
          <h1 className="display t-1 mt-3">{r.off.title}</h1>
          <p className="lead mt-5 max-w-xl text-muted">{r.off.text}</p>
          <a href={telHref(settings.phone)} className="btn btn-lg mt-8">
            <Icon name="phone" size={22} /> {prettyPhone(settings.phone)}
          </a>
        </div>
      </section>
    );
  }

  const guestsText = `${guests} ${plural(guests, r.forms.guests, locale)}`;
  const picked = tableId ? tables.find((t) => t.id === tableId) : undefined;
  const title = step === 1 ? r.when.title : step === 2 ? r.table.title : step === 3 ? r.details.title : booked?.status === "pending" ? r.done.pendingTitle : r.done.confirmedTitle;
  const chip = "inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-fg/10 px-4 text-[0.95rem] font-semibold transition-transform duration-150 active:scale-95";

  return (
    <section ref={top} data-theme={themes[step]} className="section page-top min-h-dvh scroll-mt-0 overflow-x-clip">
      <div aria-hidden="true" data-theme={wall.under} className="wall pointer-events-none absolute inset-0" />
      <motion.div key={wall.n} aria-hidden="true" data-theme={wall.over} className="wall pointer-events-none absolute inset-0" initial={wall.n ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: still ? 0 : 0.5, ease: "easeOut" }} />

      <div className="wrap-narrow relative">
        <div className="mx-auto max-w-3xl">
          {step < 4 && (
            <div className="flex items-center justify-between gap-4">
              <p className="eyebrow text-muted">
                {r.eyebrow} · {fill(r.stepOf, { n: step })}
              </p>
              <div className="flex items-center gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step}>
                {[1, 2, 3].map((n) => (
                  <motion.span key={n} layout={!still} transition={{ type: "spring", stiffness: 420, damping: 32 }} className={`h-1.5 rounded-full ${n <= step ? "bg-accent" : "bg-fg/20"}`} style={{ width: n === step ? 30 : 10 }} />
                ))}
              </div>
            </div>
          )}

          <AnimatePresence mode="wait" initial={false}>
            <motion.h1 key={step} className={`display t-1 mt-3 ${step === 4 ? "text-center" : ""}`} initial={still ? { opacity: 0 } : { y: 26, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={still ? { opacity: 0 } : { y: -18, opacity: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
              {title}
            </motion.h1>
          </AnimatePresence>

          {/* what has been chosen so far: tap a chip to go back and change it (the table step has its own row) */}
          <AnimatePresence initial={false}>
            {step === 3 && time && (
              <motion.div key="chips" className="mt-5 flex flex-wrap gap-2" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                <button type="button" onClick={() => go(1)} aria-label={r.when.change} className={chip}>
                  <Icon name="calendar" size={17} className="shrink-0" />
                  <span className="tnum min-w-0">
                    {shortDate(date, locale)} · {time} · {guests} {d.common.unit.guests}
                  </span>
                  <Icon name="edit" size={15} className="shrink-0 opacity-60" />
                </button>
                <motion.button type="button" onClick={() => go(2)} aria-label={r.table.change} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 26 }} className={chip}>
                  <Icon name="table" size={17} className="shrink-0" />
                  {picked ? fill(r.table.picked, { label: picked.label }) : r.details.anyTable}
                  <Icon name="edit" size={15} className="shrink-0 opacity-60" />
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence initial={false}>
            {notice && step < 4 && (
              <motion.p key={notice} role="alert" className="mt-4 flex items-start gap-3 rounded-2xl bg-accent px-4 py-3 font-semibold text-on-accent" initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 28 }}>
                <Icon name="info" size={20} className="mt-0.5 shrink-0" />
                <span>{notice}</span>
              </motion.p>
            )}
          </AnimatePresence>

          <div className={step === 2 ? "mt-4" : "mt-6"}>
            <AnimatePresence mode="wait" initial={false} custom={dir}>
              <motion.div
                key={step}
                custom={dir}
                variants={{
                  enter: (dx: number) => (still ? { opacity: 0 } : { opacity: 0, x: dx * 44 }),
                  show: { opacity: 1, x: 0 },
                  leave: (dx: number) => (still ? { opacity: 0 } : { opacity: 0, x: dx * -44 }),
                }}
                initial="enter"
                animate="show"
                exit="leave"
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              >
                {step === 1 && (
                  <StepWhen
                    settings={settings}
                    today={today}
                    guests={guests}
                    date={date}
                    time={time}
                    near={wish}
                    pristine={pristine}
                    onGuests={(n) => {
                      setGuests(n);
                      setTableId(null);
                    }}
                    onDate={pickDate}
                    onTime={pickTime}
                    onNext={() => go(2)}
                  />
                )}
                {step === 2 && time && (
                  <StepTable settings={settings} tables={tables} today={today} guests={guests} date={date} time={time} tableId={tableId} onGuests={setGuests} onPick={pickTable} onLost={lostTable} onNext={() => go(3)} onBack={() => go(1)} />
                )}
                {step === 3 && time && (
                  <StepDetails
                    phone={settings.phone}
                    maxGuests={cfg.maxGuests}
                    request={{ date, time, guests, tableIds: tableId ? [tableId] : undefined }}
                    summary={`${shortDate(date, locale)} · ${time} · ${guestsText} · ${picked ? fill(r.table.picked, { label: picked.label }) : r.details.anyTable}`}
                    details={details}
                    onDetails={setDetails}
                    onBooked={(b) => {
                      setBooked(b);
                      go(4);
                    }}
                    onRejected={(code, message) => {
                      // the table went to somebody else → back to the plan; the time is gone → back to step 1
                      if (code === "taken" || code === "no_fit") {
                        setTableId(null);
                        go(2, message);
                      } else {
                        setTime(null);
                        setTableId(null);
                        go(1, message);
                      }
                    }}
                  />
                )}
                {step === 4 && booked && (
                  <Done
                    booked={booked}
                    phone={settings.phone}
                    onAgain={() => {
                      setBooked(null);
                      setTime(null);
                      setTableId(null);
                      setDetails((x) => ({ ...x, occasion: "", note: "" }));
                      go(1);
                    }}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
