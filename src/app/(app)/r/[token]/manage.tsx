"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Logo } from "@/components/site/logo";
import { Mascot } from "@/components/site/mascot";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { fill } from "@/lib/dict";
import { plural } from "@/lib/dict/reserve";
import { locales } from "@/lib/i18n";
import type { ReservationStatus } from "@/lib/types";
import { cx, longDate, prettyPhone, telHref } from "@/lib/util";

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
  phone: string;
  address: string;
  mapsUrl: string;
};

const theme: Record<ReservationStatus, string> = { pending: "saffron", confirmed: "wine", seated: "forest", completed: "plum", cancelled: "ink", no_show: "ink" };
const mood: Record<ReservationStatus, "idle" | "happy" | "shy" | "oops" | "wave" | "sleep"> = { pending: "wave", confirmed: "happy", seated: "happy", completed: "idle", cancelled: "shy", no_show: "oops" };

/**
 * The page behind the link from the confirmation: what was booked, in the colour of its status
 * (amber while we check, red once the table waits, green at the table…), add to calendar, a
 * two-tap cancel and a way back to the booking screen. Refreshes by itself while the booking is open.
 */
export function Manage({ view }: { view: ManageView }) {
  const { d, locale } = useI18n();
  const m = d.reserve.manage;
  const router = useRouter();
  const toast = useToast();
  const still = useReducedMotion();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const open = view.status === "pending" || view.status === "confirmed" || view.status === "seated";

  // the owner may confirm (or the waiter seat the party) while this page is open
  useEffect(() => {
    if (!open) return;
    const tick = () => document.visibilityState === "visible" && router.refresh();
    const id = setInterval(tick, 20000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [open, router]);

  const cancel = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const res = await fetch(`/api/reservations/${view.token}/cancel`, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { code?: string };
      if (res.ok) {
        toast(m.cancelled, { icon: "check" });
        setAsking(false);
        router.refresh();
      } else setFailed(body.code === "late" ? m.late : m.cancelFail);
    } catch {
      setFailed(m.cancelFail);
    } finally {
      setBusy(false);
    }
  };

  const rise = (i: number) => ({ initial: still ? false : { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.08 + i * 0.08, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } });
  const date = longDate(view.date, locale);
  const rows: { icon: "users" | "table" | "gift" | "chat" | "pin"; label: string; value: string; href?: string }[] = [
    { icon: "users", label: m.guests, value: `${view.guests} ${plural(view.guests, d.reserve.forms.guests, locale)} · ${view.name}` },
    { icon: "table", label: m.table, value: view.tables || m.tableAny },
    ...(view.occasion ? [{ icon: "gift" as const, label: m.occasion, value: view.occasion }] : []),
    ...(view.note ? [{ icon: "chat" as const, label: m.note, value: view.note }] : []),
    { icon: "pin", label: m.where, value: view.address, href: view.mapsUrl },
  ];

  return (
    <main data-theme={theme[view.status]} className="flex min-h-dvh flex-col bg-bg text-fg transition-[background-color,color] duration-700">
      <header className="wrap-narrow flex items-center justify-between gap-4 pt-5">
        <Link href={`/${locale}`} aria-label="Zamkowa" className="block w-28 shrink-0">
          <Logo tone="mono" className="h-auto w-full" />
        </Link>
        <nav aria-label="Language" className="flex gap-1 rounded-full bg-fg/10 p-1 text-sm font-semibold">
          {locales.map((l) => (
            <Link key={l} href={`/r/${view.token}?lang=${l}`} replace scroll={false} aria-current={l === locale ? "true" : undefined} className={cx("grid h-9 min-w-11 place-items-center rounded-full px-2 uppercase", l === locale ? "bg-fg text-bg" : "text-fg/75")}>
              {l}
            </Link>
          ))}
        </nav>
      </header>

      <div className="wrap-narrow flex-1 pb-10 pt-8 sm:pt-12">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow text-fg/70">
              {m.eyebrow} · <span className="tnum">{view.code}</span>
            </p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.h1 key={view.status} initial={still ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={still ? undefined : { opacity: 0, y: -14 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="display t-1 mt-2 text-balance">
                {m.title[view.status]}
              </motion.h1>
            </AnimatePresence>
          </div>
          <div className="-mb-1 w-24 shrink-0 sm:w-32">
            <Mascot mood={mood[view.status]} />
          </div>
        </div>
        <motion.p {...rise(0)} className="lead mt-4 max-w-xl text-fg/85">
          {fill(m.text[view.status], { mail: view.hasEmail ? m.mailToo : "" })}
        </motion.p>

        {/* the "ticket": the hour is the biggest thing on the page */}
        <motion.section {...rise(1)} data-theme="paper" className={cx("mt-7 overflow-hidden rounded-[2rem] bg-bg text-fg shadow-xl", !open && "opacity-90")}>
          <div className="flex items-end justify-between gap-4 px-5 pt-5 sm:px-7 sm:pt-7">
            <div className="min-w-0">
              <p className="eyebrow text-muted">{m.when}</p>
              <p className="mt-1 text-lg font-semibold first-letter:uppercase">{date}</p>
            </div>
            <p className={cx("display tnum text-[4.2rem] leading-[0.85] sm:text-[5.5rem]", open ? "text-accent" : "text-muted line-through decoration-2")}>{view.time}</p>
          </div>
          <div className="relative my-5 border-t-2 border-dashed border-line">
            <span className="absolute -left-3 -top-3 size-6 rounded-full" style={{ background: `var(--c-${theme[view.status]})` }} />
            <span className="absolute -right-3 -top-3 size-6 rounded-full" style={{ background: `var(--c-${theme[view.status]})` }} />
          </div>
          <dl className="space-y-3.5 px-5 pb-5 sm:px-7 sm:pb-7">
            {rows.map((row) => (
              <div key={row.label} className="flex items-start gap-3">
                <Icon name={row.icon} size={20} className="mt-0.5 shrink-0 text-accent" />
                <div className="min-w-0">
                  <dt className="text-sm text-muted">{row.label}</dt>
                  <dd className="font-semibold [overflow-wrap:anywhere]">
                    {row.href ? (
                      <a href={row.href} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-4">
                        {row.value}
                      </a>
                    ) : (
                      row.value
                    )}
                  </dd>
                </div>
              </div>
            ))}
          </dl>
          {open && view.status !== "seated" && (
            <p className="flex items-start gap-2.5 border-t border-line bg-fg/[0.04] px-5 py-3.5 text-sm text-muted sm:px-7">
              <Icon name="clock" size={18} className="mt-0.5 shrink-0" /> {m.hold}
            </p>
          )}
        </motion.section>

        <motion.div {...rise(2)} className="mt-6 flex flex-col gap-2.5">
          {open && view.status !== "seated" && (
            <a href={`/api/reservations/${view.token}/ics?lang=${locale}`} className="btn btn-lg btn-block">
              <Icon name="calendar" size={20} /> {m.calendar}
            </a>
          )}
          {!open && (
            <Link href={`/${locale}/rezerwacja`} className="btn btn-lg btn-block">
              <Icon name="table" size={20} /> {m.rebook}
            </Link>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <a href={telHref(view.phone)} className="btn btn-soft" aria-label={`${d.common.cta.call}: ${prettyPhone(view.phone)}`}>
              <Icon name="phone" size={18} /> {d.common.cta.call}
            </a>
            <a href={view.mapsUrl} target="_blank" rel="noreferrer" className="btn btn-soft !whitespace-normal text-center leading-tight">
              <Icon name="navigation" size={18} /> {d.common.cta.route}
            </a>
          </div>

          {view.canCancel && (
            <div className="mt-2">
              <AnimatePresence mode="wait" initial={false}>
                {asking ? (
                  <motion.div key="ask" initial={still ? false : { opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={still ? undefined : { opacity: 0, scale: 0.97 }} transition={{ duration: 0.2 }} className="rounded-3xl border border-line bg-fg/[0.06] p-4">
                    <p className="text-center font-semibold">{m.cancelAsk}</p>
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)} disabled={busy}>
                        {m.cancelNo}
                      </button>
                      <button type="button" className="btn btn-ink" onClick={cancel} disabled={busy}>
                        {busy ? <Dots /> : m.cancelYes}
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.button key="btn" type="button" initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={still ? undefined : { opacity: 0 }} transition={{ duration: 0.15 }} className="btn btn-ghost btn-block" onClick={() => setAsking(true)}>
                    <Icon name="x" size={18} /> {m.cancel}
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          )}
          {!view.canCancel && open && view.status !== "seated" && <p className="mt-2 text-center text-sm text-fg/75">{m.late}</p>}
          {failed && (
            <p role="alert" className="mt-1 text-center font-semibold">
              {failed}{" "}
              <a href={telHref(view.phone)} className="tnum underline underline-offset-4">
                {prettyPhone(view.phone)}
              </a>
            </p>
          )}
        </motion.div>
      </div>
    </main>
  );
}
