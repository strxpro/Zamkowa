"use client";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Logo } from "@/components/site/logo";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Mark } from "@/components/ui/mark";
import { fill } from "@/lib/dict";
import { plural } from "@/lib/dict/reserve";
import { locales } from "@/lib/i18n";
import type { ReservationStatus } from "@/lib/types";
import { cx, longDate, prettyPhone, telHref } from "@/lib/util";
import "./r.css";

export type ManageView = {
  token: string;
  code: string;
  status: ReservationStatus;
  date: string;
  time: string;
  guests: number;
  name: string;
  /** "5" / "5 i 6" / "" when the room has changed since */
  tables: string;
  note?: string;
  occasion?: string;
  hasEmail: boolean;
  canCancel: boolean;
  /** the booked time has run out and nobody closed the booking: it is history, not a plan */
  past: boolean;
  phone: string;
  address: string;
  mapsUrl: string;
};

type Phase = ReservationStatus | "past";
type Mood = "idle" | "happy" | "shy" | "oops" | "wave" | "sleep";

/** The page takes the colour of where the booking stands: plaster while we check, the logo red once the table waits. */
const THEME: Record<Phase, string> = { pending: "sand", confirmed: "wine", seated: "oxblood", completed: "navy", cancelled: "ink", no_show: "ink", past: "navy" };
const MOOD: Record<Phase, Mood> = { pending: "wave", confirmed: "happy", seated: "happy", completed: "idle", cancelled: "shy", no_show: "oops", past: "sleep" };
const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * The page behind the link from the confirmation: one screen on a phone. What was booked as a ticket
 * (the hour is the one big thing), add to calendar, call, the way here and a two-tap cancel that
 * asks right where it was tapped. A booking whose time has run out says so and offers a new one.
 * Refreshes by itself while the owner can still change it.
 */
export function Manage({ view }: { view: ManageView }) {
  const { d, locale } = useI18n();
  const m = d.reserve.manage;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const ask = useRef<HTMLDivElement>(null);
  const phase: Phase = view.past ? "past" : view.status;
  /** still ahead: the calendar, the hold and the cancel belong to it */
  const ahead = phase === "pending" || phase === "confirmed";
  const live = ahead || phase === "seated";

  // the owner may confirm (or the waiter seat the party) while this page is open
  useEffect(() => {
    if (!live) return;
    const tick = () => document.visibilityState === "visible" && router.refresh();
    const id = setInterval(tick, 20000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [live, router]);

  // the question opens where the finger is; on a short screen bring its two buttons into view
  useEffect(() => {
    if (asking) ask.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [asking]);

  const cancel = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const res = await fetch(`/api/reservations/${view.token}/cancel`, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { code?: string };
      if (res.ok) {
        // the answer is the page itself: it turns soot-black and says the booking is cancelled
        router.refresh();
        return;
      }
      setFailed(body.code === "late" ? m.late : m.cancelFail);
      setBusy(false);
    } catch {
      setFailed(m.cancelFail);
      setBusy(false);
    }
  };

  const rise = (i: number) => ({ initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.05 + i * 0.07, duration: 0.45, ease: EASE } });
  const date = longDate(view.date, locale);

  return (
    <MotionConfig reducedMotion="user">
      <main data-theme={THEME[phase]} className="wall flex min-h-dvh flex-col text-fg transition-[background-color,color] duration-700">
        <header className="wrap-narrow flex items-center justify-between gap-4 pt-[max(0.9rem,env(safe-area-inset-top))] sm:!max-w-[38rem]">
          <Link href={`/${locale}`} aria-label="Zamkowa" className="block w-24 shrink-0">
            <Logo tone="mono" className="h-auto w-full" />
          </Link>
          <nav aria-label={d.common.lang.label} className="flex gap-1 rounded-full bg-fg/10 p-1 text-sm font-semibold">
            {locales.map((l) => (
              <Link key={l} href={`/r/${view.token}?lang=${l}`} replace scroll={false} aria-current={l === locale ? "true" : undefined} className={cx("grid h-9 min-w-11 place-items-center rounded-full px-2 uppercase", l === locale ? "bg-fg text-bg" : "text-fg/75")}>
                {l}
              </Link>
            ))}
          </nav>
        </header>

        <div className="wrap-narrow flex flex-1 flex-col pb-[max(1rem,env(safe-area-inset-bottom))] pt-5 sm:!max-w-[38rem] sm:pb-12 sm:pt-10">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="eyebrow text-fg/70">
                {m.eyebrow} · <span className="tnum">{view.code}</span>
              </p>
              <AnimatePresence mode="wait" initial={false}>
                <motion.h1 key={phase} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35, ease: EASE }} className="display t-2 mt-2 text-balance">
                  {m.title[phase]}
                </motion.h1>
              </AnimatePresence>
            </div>
            <div className="mt-1 w-14 shrink-0 sm:w-20">
              <Mark mood={MOOD[phase]} />
            </div>
          </div>
          <motion.p {...rise(0)} className="mt-3 max-w-xl text-fg/85 sm:text-lg">
            {fill(m.text[phase], { mail: view.hasEmail ? m.mailToo : "" })}
          </motion.p>

          {/* the ticket: two halves and a torn line with real holes in the wall; the hour is the biggest thing */}
          <motion.section {...rise(1)} data-theme="paper" className="r-ticket mt-5 text-fg">
            <div className="r-ticket-top flex items-end justify-between gap-4 rounded-t-xl bg-bg px-5 pb-4 pt-4 sm:px-7 sm:pt-8">
              <div className="min-w-0">
                <p className="eyebrow text-muted">{m.when}</p>
                <p className="mt-1 text-lg font-semibold leading-snug first-letter:uppercase">{date}</p>
              </div>
              <p className={cx("display tnum text-[clamp(3.3rem,18vw,4.4rem)] !leading-[0.82] sm:text-[5.5rem]", live ? "text-accent" : "text-muted line-through decoration-2")}>{view.time}</p>
            </div>
            <div className="r-ticket-bottom rounded-b-xl border-t-2 border-dashed border-line bg-bg px-5 pb-4 pt-4 sm:px-7 sm:pb-6">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                <Detail icon="users" label={m.guests} value={`${view.guests} ${plural(view.guests, d.reserve.forms.guests, locale)} · ${view.name}`} />
                <Detail icon="table" label={m.table} value={view.tables || m.tableAny} />
                {view.occasion && <Detail icon="gift" label={m.occasion} value={view.occasion} />}
                {view.note && <Detail icon="chat" label={m.note} value={view.note} wide clamp />}
              </dl>
              {ahead && (
                <p className="mt-3.5 flex items-start gap-2 border-t border-line pt-3 text-[0.95rem] leading-snug text-muted">
                  <Icon name="clock" size={18} className="mt-0.5 shrink-0" /> {m.hold}
                </p>
              )}
            </div>
          </motion.section>

          {/* the thumb's part of the screen */}
          <motion.div {...rise(2)} className="mt-auto flex flex-col gap-2.5 pt-5 sm:mt-0 sm:pt-6">
            {ahead && (
              <a href={`/api/reservations/${view.token}/ics?lang=${locale}`} className="btn btn-lg btn-block">
                <Icon name="calendar" size={20} /> {m.calendar}
              </a>
            )}
            {!live && (
              <Link href={`/${locale}/rezerwacja`} className="btn btn-lg btn-block">
                <Icon name="table" size={20} /> {m.rebook}
              </Link>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <a href={telHref(view.phone)} className="btn btn-soft" aria-label={`${d.common.cta.call}: ${prettyPhone(view.phone)}`}>
                <Icon name="phone" size={18} /> {d.common.cta.call}
              </a>
              <a href={view.mapsUrl} target="_blank" rel="noreferrer" title={view.address} aria-label={`${d.common.cta.route}: ${view.address}`} className="btn btn-soft !whitespace-normal text-center leading-tight">
                <Icon name="navigation" size={18} /> {d.common.cta.route}
              </a>
            </div>

            {view.canCancel && (
              <AnimatePresence mode="popLayout" initial={false}>
                {asking ? (
                  <motion.div key="ask" ref={ask} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.2, ease: EASE }}>
                    <p className="pb-2 text-center font-semibold">{m.cancelAsk}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)} disabled={busy}>
                        {m.cancelNo}
                      </button>
                      <button type="button" className="btn btn-ink" onClick={cancel} disabled={busy} aria-busy={busy}>
                        {busy ? <Dots /> : m.cancelYes}
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.button key="btn" type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="btn btn-ghost btn-block" onClick={() => setAsking(true)}>
                    <Icon name="x" size={18} /> {m.cancel}
                  </motion.button>
                )}
              </AnimatePresence>
            )}
            {!view.canCancel && ahead && <p className="text-center text-[0.95rem] text-fg/80">{m.late}</p>}
            {failed && (
              <p role="alert" className="text-center font-semibold">
                {failed}{" "}
                <a href={telHref(view.phone)} className="tnum underline underline-offset-4">
                  {prettyPhone(view.phone)}
                </a>
              </p>
            )}
          </motion.div>
        </div>
      </main>
    </MotionConfig>
  );
}

function Detail({ icon, label, value, wide, clamp }: { icon: "users" | "table" | "gift" | "chat"; label: string; value: string; wide?: boolean; clamp?: boolean }) {
  return (
    <div className={cx("flex min-w-0 items-start gap-2.5", wide && "col-span-2")}>
      <Icon name={icon} size={19} className="mt-0.5 shrink-0 text-accent" />
      <div className="min-w-0">
        <dt className="text-sm text-muted">{label}</dt>
        <dd className={cx("font-semibold leading-snug [overflow-wrap:anywhere]", clamp && "line-clamp-2")}>{value}</dd>
      </div>
    </div>
  );
}
