"use client";
import { motion } from "motion/react";
import { useState } from "react";
import { useI18n } from "@/components/i18n";
import { useMascot } from "@/components/mascot/context";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { fill } from "@/lib/dict";
import { occasionKeys, type OccasionKey } from "@/lib/dict/reserve";
import { prettyPhone, telHref } from "@/lib/util";
import { Bar } from "./bar";
import { emailOk, phoneOk, type Booked, type Details } from "./shared";

/** codes that mean "this table / this time is gone", not "fix the form" */
const MOVED = new Set(["taken", "no_fit", "full", "too_soon", "past", "closed", "outside_hours"]);

/**
 * Step 3 — "Twoje dane": name, phone (required), e-mail (optional: confirmation + reminder), an
 * occasion, a note. Sends the booking; the server decides (availability is never trusted to the
 * browser) and answers with the booking or with a code this step turns into a friendly sentence.
 */
export function StepDetails({
  phone,
  maxGuests,
  request,
  summary,
  details,
  onDetails,
  onBooked,
  onRejected,
}: {
  phone: string;
  maxGuests: number;
  request: { date: string; time: string; guests: number; tableIds?: string[] };
  summary: string;
  details: Details;
  onDetails: (d: Details) => void;
  onBooked: (b: Booked) => void;
  /** the table or the time is no longer available: the page moves the guest back */
  onRejected: (code: string, message: string) => void;
}) {
  const { d, locale } = useI18n();
  const r = d.reserve;
  const x = r.details;
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Details>) => onDetails({ ...details, ...patch });
  const mascot = useMascot();

  const bad = {
    name: details.name.trim().length < 2,
    phone: !phoneOk(details.phone),
    email: !emailOk(details.email),
  };

  const submit = async () => {
    setTried(true);
    setError(null);
    if (bad.name || bad.phone || bad.email) {
      // the first field that is wrong gets the focus, and the mascot points at it
      const [auto, label] = bad.name ? ["name", x.name] : bad.phone ? ["tel", d.common.form.phone] : ["email", x.email];
      const el = document.querySelector<HTMLElement>(`input[autocomplete="${auto}"]`);
      el?.focus();
      mascot.forgot(label, el);
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...request, name: details.name.trim(), phone: details.phone.trim(), email: details.email.trim() || undefined, occasion: details.occasion || undefined, note: details.note.trim() || undefined, locale }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; reservation?: Booked; code?: string };
      if (res.ok && json.reservation) return onBooked(json.reservation);
      const code = json.code ?? "";
      const known = (r.errors as Record<string, string>)[code];
      const message = known ? fill(known, { max: maxGuests }) : d.common.form.error;
      if (MOVED.has(code)) onRejected(code, message);
      else setError(message);
    } catch {
      setError(d.common.form.error);
    } finally {
      setSending(false);
    }
  };

  const field = (invalid: boolean) => `input ${tried && invalid ? "!shadow-[inset_0_0_0_2px_var(--c-bad)]" : ""}`;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card p-4 sm:p-7">
        <p className="eyebrow text-muted">{x.summary}</p>
        <p className="mt-1.5 font-semibold first-letter:uppercase">{summary}</p>

        <hr className="hairline my-5" />

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            <span>{x.name}</span>
            <input className={field(bad.name)} value={details.name} onChange={(e) => set({ name: e.target.value })} placeholder={x.namePh} autoComplete="name" autoCapitalize="words" enterKeyHint="next" maxLength={80} aria-invalid={tried && bad.name} required />
            {tried && bad.name && <small className="text-sm font-semibold text-bad">{d.common.form.required}</small>}
          </label>
          <label className="field">
            <span>{d.common.form.phone}</span>
            <input className={field(bad.phone)} value={details.phone} onChange={(e) => set({ phone: e.target.value })} type="tel" inputMode="tel" autoComplete="tel" placeholder="600 700 800" enterKeyHint="next" maxLength={30} aria-invalid={tried && bad.phone} required />
            {tried && bad.phone ? <small className="text-sm font-semibold text-bad">{d.common.form.badPhone}</small> : <small className="text-sm text-muted">{x.phoneHint}</small>}
          </label>
          <label className="field sm:col-span-2">
            <span>
              {x.email} · {d.common.form.optional}
            </span>
            <input className={field(bad.email)} value={details.email} onChange={(e) => set({ email: e.target.value })} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="ty@example.com" enterKeyHint="next" maxLength={120} aria-invalid={tried && bad.email} />
            {tried && bad.email && <small className="text-sm font-semibold text-bad">{d.common.form.badEmail}</small>}
          </label>
        </div>

        <fieldset className="mt-5">
          <legend className="label">
            {x.occasion} · {d.common.form.optional}
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {occasionKeys.map((key: OccasionKey) => {
              const on = details.occasion === key;
              return (
                <motion.button key={key} type="button" aria-pressed={on} onClick={() => set({ occasion: on ? "" : key })} whileTap={{ scale: 0.94 }} className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[0.95rem] font-semibold transition-colors ${on ? "bg-accent text-on-accent" : "bg-fg/8 text-fg"}`}>
                  {on && <Icon name="check" size={16} strokeWidth={2.4} />}
                  {r.occasions[key]}
                </motion.button>
              );
            })}
          </div>
        </fieldset>

        <label className="field mt-5">
          <span>
            {x.note} · {d.common.form.optional}
          </span>
          <textarea className="input" value={details.note} onChange={(e) => set({ note: e.target.value })} placeholder={x.notePh} maxLength={500} rows={3} />
        </label>

        <p className="mt-4 flex items-start gap-2 text-sm text-muted">
          <Icon name="info" size={17} className="mt-0.5 shrink-0" /> {x.privacy}
        </p>
      </div>

      {error && (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-bad/12 px-4 py-3 font-semibold text-bad">
          <span className="min-w-0 flex-1">{error}</span>
          <a href={telHref(phone)} className="btn btn-sm btn-ink">
            <Icon name="phone" size={16} /> {prettyPhone(phone)}
          </a>
        </div>
      )}

      <Bar>
        <button type="submit" className="btn btn-lg btn-block" disabled={sending}>
          {sending ? (
            <>
              {d.common.form.sending} <Dots />
            </>
          ) : (
            <>
              <Icon name="check" size={20} strokeWidth={2.4} /> {x.cta}
            </>
          )}
        </button>
      </Bar>
    </form>
  );
}
