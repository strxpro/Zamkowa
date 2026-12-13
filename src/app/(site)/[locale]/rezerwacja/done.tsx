"use client";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useI18n } from "@/components/i18n";
import { Mark } from "@/components/ui/mark";
import { CheckMark } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/dict";
import { plural } from "@/lib/dict/reserve";
import { longDate, prettyPhone, telHref } from "@/lib/util";
import type { Booked } from "./shared";

/**
 * The result screen: the check draws itself, the knight jumps, the booking code comes in big.
 * Wording depends on whether the booking is already confirmed (autoConfirm) or waits for the owner.
 */
export function Done({ booked, phone, onAgain }: { booked: Booked; phone: string; onAgain: () => void }) {
  const { d, locale } = useI18n();
  const r = d.reserve;
  const x = r.done;
  const still = useReducedMotion();
  const pending = booked.status === "pending";
  const date = longDate(booked.date, locale);
  const rise = (i: number) => ({ initial: still ? false : { opacity: 0, y: 22 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.25 + i * 0.09, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } });

  return (
    <div className="flex flex-col items-center text-center">
      {/* one sign of what happened: the tick that draws itself, or a clock while the table waits for a yes */}
      <div className="-mt-2 flex justify-center">
        {pending ? (
          <div className="w-[5.25rem]">
            <Mark mood="sleep" />
          </div>
        ) : (
          <CheckMark size={84} />
        )}
      </div>

      <motion.p {...rise(0)} className="lead mt-5 max-w-xl text-fg/85">
        {fill(pending ? x.pendingText : x.confirmedText, { date, time: booked.time })}
      </motion.p>

      <motion.div {...rise(1)} className="card mt-7 w-full max-w-md p-5 text-left sm:p-6">
        <p className="eyebrow text-muted">{x.code}</p>
        <p className="display tnum mt-1 text-[3.2rem] leading-none text-accent sm:text-6xl">{booked.code}</p>
        <hr className="hairline my-4" />
        <ul className="space-y-2.5 font-semibold">
          <li className="flex items-center gap-3">
            <Icon name="calendar" size={20} className="shrink-0 text-accent" />
            <span className="first-letter:uppercase">
              {date}, <span className="tnum">{booked.time}</span>
            </span>
          </li>
          <li className="flex items-center gap-3">
            <Icon name="users" size={20} className="shrink-0 text-accent" />
            {booked.guests} {plural(booked.guests, r.forms.guests, locale)}
          </li>
          {booked.tables && (
            <li className="flex items-center gap-3">
              <Icon name="table" size={20} className="shrink-0 text-accent" />
              {fill(r.table.picked, { label: booked.tables })}
            </li>
          )}
        </ul>
        <p className="mt-4 text-sm text-muted">
          {booked.email ? `${fill(x.mail, { email: booked.email })} ` : ""}
          {x.hold}
        </p>
      </motion.div>

      <motion.div {...rise(2)} className="mt-6 flex w-full max-w-md flex-col gap-2.5">
        <a href={`/api/reservations/${booked.token}/ics?lang=${locale}`} className="btn btn-lg btn-block">
          <Icon name="calendar" size={20} /> {x.calendar}
        </a>
        <Link href={`/r/${booked.token}?lang=${locale}`} className="btn btn-soft btn-block">
          {x.manage} <Icon name="arrow" size={18} />
        </Link>
        <div className="grid grid-cols-2 gap-2.5">
          <a href={telHref(phone)} className="btn btn-ghost" aria-label={`${d.common.cta.call}: ${prettyPhone(phone)}`}>
            <Icon name="phone" size={18} /> {d.common.cta.call}
          </a>
          <button type="button" onClick={onAgain} className="btn btn-ghost !whitespace-normal text-center leading-tight">
            {x.again}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
