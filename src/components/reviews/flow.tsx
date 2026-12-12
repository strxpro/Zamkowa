"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useI18n } from "@/components/i18n";
import { Mascot, type Mood } from "@/components/site/mascot";
import { CheckMark, Dots } from "@/components/ui/controls";
import { GoogleG, Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import type { Review } from "@/lib/types";
import { api } from "@/lib/use-live";
import { StarInput } from "@/components/ui/stars";
import { PhotoField, useReviewPhoto } from "./photo-field";

const TEXT_MAX = 1000;
/** a person needs a moment to tap the stars and read the form; anything faster is a script */
const MIN_MS = 3200;

type Sent = { id: string; token: string; status: "pending" | "published"; google: boolean; /** a good review waiting only because of its photo */ held?: boolean; text: string; hasContact: boolean };

const spring = { type: "spring" as const, stiffness: 300, damping: 30 };

/** Copy without waiting for a promise, so the link that was clicked can still open its new tab. */
function copyNow(text: string): boolean {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    area.remove();
    if (ok) return true;
  } catch {}
  void navigator.clipboard?.writeText(text).catch(() => {});
  return Boolean(navigator.clipboard);
}

/**
 * The rating flow: stars first, then the form opens under them inside the same card, then the card
 * turns into the answer. What the answer says depends on the owner's two thresholds (passed in from
 * settings.reviews — nothing here is hard-coded):
 *   below `publishMin`   → "it went straight to the owner" (it waits for her decision; we say neither
 *                          "published" nor "hidden"), with a way to leave a phone / e-mail
 *   at or above it       → published at once
 *   at or above `googleMin` → one more step: copy the text and open the Google review page
 * The Google link is offered after every rating — as the big step or as a quiet line.
 */
export function ReviewFlow({ publishMin, googleMin, googleUrl, source = "site" }: { publishMin: number; googleMin: number; googleUrl: string; source?: Review["source"] }) {
  const { d, locale } = useI18n();
  const r = d.reviews;
  const toast = useToast();
  const router = useRouter();
  const reduce = useReducedMotion();

  const opened = useRef(0);
  const wrap = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [trap, setTrap] = useState("");
  const [sending, setSending] = useState(false);
  /** `text` errors sit right under the text field, everything else above the send button */
  const [error, setError] = useState<{ at: "text" | "form"; msg: string } | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [googleOpen, setGoogleOpen] = useState(true);
  const [contactState, setContactState] = useState<"idle" | "sending" | "saved">("idle");
  const photo = useReviewPhoto();

  const low = rating > 0 && rating < publishMin;

  useEffect(() => {
    opened.current = Date.now();
  }, []);

  // the card got shorter: bring the answer into view instead of leaving the guest looking at the wall below
  useEffect(() => {
    if (sent) wrap.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [sent, reduce]);

  const mood: Mood = sent ? (sent.status === "published" || sent.held ? "wave" : "idle") : rating === 0 ? "idle" : rating <= 2 ? "oops" : rating === 3 ? "shy" : rating === 4 ? "wave" : "happy";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending || !rating) return;
    if (low && text.trim().length < 3) {
      setError({ at: "text", msg: r.form.textRequired });
      textRef.current?.focus();
      return;
    }
    setSending(true);
    setError(null);
    const wait = MIN_MS - (Date.now() - opened.current);
    // a picture still on its way is waited for; one that failed is simply left out (the review goes anyway)
    const [photoUrl] = await Promise.all([photo.settled(), wait > 0 ? new Promise((done) => setTimeout(done, wait)) : null]);
    try {
      const res = await api<{ id: string; token: string; status: "pending" | "published"; google: boolean; held?: boolean }>("/api/reviews", {
        rating,
        name,
        text,
        contact: low ? contact : "",
        ...(photoUrl ? { photo: photoUrl } : {}),
        locale,
        source,
        website: trap,
        elapsed: Date.now() - opened.current,
      });
      if (res.id) photo.keep();
      // the guest pressed "send" while the picture was still uploading and the upload then failed
      if (photo.picked && !photoUrl) toast(r.photo.sentWithout, { tone: "info", icon: "image" });
      setGoogleOpen(true);
      setSent({ ...res, text: text.trim(), hasContact: low && contact.trim().length >= 5 });
      router.refresh();
    } catch (err) {
      const code = (err as Error).message;
      setError(code === "text" ? { at: "text", msg: r.form.textRequired } : { at: "form", msg: code === "limit" ? r.errors.limit : r.errors.generic });
    } finally {
      setSending(false);
    }
  }

  async function saveContact(e: FormEvent) {
    e.preventDefault();
    if (!sent || contact.trim().length < 5 || contactState !== "idle") return;
    setContactState("sending");
    try {
      await api(`/api/reviews/${sent.id}`, { token: sent.token, contact }, "PATCH");
      setContactState("saved");
    } catch {
      setContactState("idle");
      toast(r.errors.generic, { tone: "bad" });
    }
  }

  function copyAndOpen() {
    // the link itself opens Google in a new tab; here we only put the guest's words on the clipboard
    if (sent?.text && copyNow(sent.text)) toast(r.google.copied, { icon: "copy" });
  }

  const quietGoogle = (label: string) => (
    <a href={googleUrl} target="_blank" rel="noopener noreferrer" className="mx-auto mt-5 flex min-h-11 w-fit items-center gap-2 rounded-full px-3 text-sm font-semibold text-muted underline-offset-4 transition-colors hover:text-fg hover:underline">
      <GoogleG size={16} />
      {label}
      <Icon name="arrowUpRight" size={14} />
    </a>
  );

  const googleStep = sent && (
    <motion.div key="google" layout="position" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={spring} className="mt-6 rounded-[1.5rem] bg-fg/6 p-4 text-left sm:p-5">
      <p className="flex items-center gap-2.5 text-lg font-semibold leading-tight">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white shadow-[inset_0_0_0_1px_var(--line)]">
          <GoogleG size={18} />
        </span>
        {r.google.stepTitle}
      </p>
      <p className="mt-2 text-muted">{sent.text ? r.google.stepText : r.google.stepTextEmpty}</p>
      {sent.text && (
        <figure className="mt-3">
          <figcaption className="eyebrow text-muted">{r.google.yourWords}</figcaption>
          <blockquote className="mt-1.5 max-h-44 overflow-y-auto whitespace-pre-line break-words rounded-2xl bg-card p-3.5 shadow-[inset_0_0_0_1.5px_var(--line)]">{sent.text}</blockquote>
        </figure>
      )}
      <a href={googleUrl} target="_blank" rel="noopener noreferrer" onClick={copyAndOpen} className="btn btn-block mt-4">
        <Icon name={sent.text ? "copy" : "external"} size={18} />
        {sent.text ? r.google.copyOpen : r.google.open}
      </a>
      <button type="button" onClick={() => setGoogleOpen(false)} className="mx-auto mt-1 block min-h-11 rounded-full px-5 text-sm font-semibold text-muted transition-colors hover:text-fg">
        {r.google.later}
      </button>
    </motion.div>
  );

  return (
    <div ref={wrap} className="relative mx-auto w-full max-w-xl scroll-mt-48">
      {/* the knight stands behind the card and looks over its edge */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-[6.5rem] right-4 w-[7.5rem] sm:-top-[7.8rem] sm:right-8 sm:w-36">
        <Mascot mood={mood} />
      </div>

      <motion.div
        layout
        layoutDependency={`${rating > 0}|${low}|${error?.at ?? ""}|${Boolean(photo.picked)}|${photo.error}|${sent?.status ?? ""}|${googleOpen}|${contactState}`}
        transition={spring}
        data-theme="paper"
        style={{ borderRadius: 32 }}
        className="relative bg-card p-5 text-fg shadow-[0_30px_60px_-30px_rgb(0_0_0/0.55)] sm:p-8"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {!sent ? (
            <motion.div key="ask" layout="position" exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.2 }}>
              <p className="eyebrow text-center text-muted">{r.pick}</p>
              <div className="mt-3">
                <StarInput
                  value={rating}
                  size={46}
                  labels={r.stars}
                  label={r.pick}
                  onChange={(v) => {
                    setRating(v);
                    setError(null);
                  }}
                />
              </div>

              <AnimatePresence initial={false}>
                {rating > 0 && (
                  <motion.form key="form" layout="position" onSubmit={submit} noValidate initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="mt-4 grid gap-4">
                    <label className="field">
                      <span>
                        {low ? r.form.textLow : r.form.textHigh}
                        {!low && <span className="font-normal"> · {d.common.form.optional}</span>}
                      </span>
                      <textarea
                        ref={textRef}
                        className="input"
                        rows={4}
                        maxLength={TEXT_MAX}
                        value={text}
                        placeholder={low ? r.form.placeholderLow : r.form.placeholderHigh}
                        aria-invalid={error?.at === "text"}
                        onChange={(e) => {
                          setText(e.target.value);
                          setError(null);
                        }}
                      />
                      <span className="-mt-0.5 flex items-start justify-between gap-3 font-normal">
                        <span role="alert" className="text-sm font-semibold text-accent">
                          {error?.at === "text" ? error.msg : ""}
                        </span>
                        <span className={`tnum shrink-0 text-xs ${text.length > TEXT_MAX - 60 ? "font-semibold text-accent" : ""}`}>
                          {text.length} / {TEXT_MAX}
                        </span>
                      </span>
                    </label>

                    <PhotoField photo={photo} />

                    <label className="field">
                      <span>
                        {r.form.name}
                        <span className="font-normal"> · {d.common.form.optional}</span>
                      </span>
                      <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" autoCapitalize="words" placeholder={r.form.namePlaceholder} />
                    </label>

                    <AnimatePresence initial={false}>
                      {low && (
                        <motion.label key="contact" className="field" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}>
                          <span>
                            {r.form.contact}
                            <span className="font-normal"> · {d.common.form.optional}</span>
                          </span>
                          <input className="input" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} inputMode="email" autoComplete="off" autoCapitalize="none" placeholder={r.form.contactPlaceholder} />
                          <small className="text-sm text-muted">{r.form.contactHint}</small>
                        </motion.label>
                      )}
                    </AnimatePresence>

                    {/* honeypot: people never see or reach this field, scripts fill it in */}
                    <div aria-hidden="true" className="pointer-events-none absolute -left-[200vw] top-0 h-0 w-0 overflow-hidden opacity-0">
                      <label>
                        Website
                        <input name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
                      </label>
                    </div>

                    {error?.at === "form" && (
                      <p role="alert" className="flex items-start gap-2 rounded-2xl bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">
                        <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
                        {error.msg}
                      </p>
                    )}

                    <motion.div layout="position" className="grid gap-3">
                      <button className="btn btn-lg btn-block" disabled={sending}>
                        {sending ? <Dots /> : r.form.send}
                      </button>
                      <p className="text-center text-sm text-muted">{r.form.note}</p>
                    </motion.div>
                  </motion.form>
                )}
              </AnimatePresence>
            </motion.div>
          ) : sent.status === "pending" && !sent.held ? (
            <motion.div key="low" layout="position" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.12 }} className="text-center">
              <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.2 }} className="mx-auto grid size-16 place-items-center rounded-full bg-accent text-on-accent">
                <Icon name="mail" size={28} />
              </motion.span>
              <h2 className="display t-3 mt-5">{r.low.title}</h2>
              <p className="mt-3 text-muted">{sent.hasContact || contactState === "saved" ? r.low.textContact : r.low.text}</p>

              {!sent.hasContact &&
                (contactState === "saved" ? (
                  <motion.p initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={spring} className="mx-auto mt-5 flex w-fit items-center gap-2 rounded-full bg-ok/15 px-4 py-2.5 font-semibold">
                    <Icon name="check" size={18} strokeWidth={2.4} />
                    {r.low.contactSaved}
                  </motion.p>
                ) : (
                  <form onSubmit={saveContact} className="mt-6 rounded-[1.5rem] bg-fg/6 p-4 text-left sm:p-5">
                    <p className="text-lg font-semibold leading-tight">{r.low.contactTitle}</p>
                    <p className="mt-1 text-muted">{r.low.contactText}</p>
                    <label className="field mt-3">
                      <span className="sr-only">{r.form.contact}</span>
                      <input className="input" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} inputMode="email" autoComplete="off" autoCapitalize="none" placeholder={r.form.contactPlaceholder} />
                    </label>
                    <button className="btn btn-block mt-3" disabled={contact.trim().length < 5 || contactState === "sending"}>
                      {contactState === "sending" ? <Dots /> : r.low.contactSend}
                    </button>
                  </form>
                ))}

              <AnimatePresence initial={false}>{sent.google && googleOpen && googleStep}</AnimatePresence>
              {(!sent.google || !googleOpen) && quietGoogle(r.low.google)}
            </motion.div>
          ) : (
            <motion.div key="high" layout="position" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.12 }} className="text-center">
              <div className="flex justify-center">
                <CheckMark size={76} />
              </div>
              <h2 className="display t-2 mt-4">{r.high.title}</h2>
              <p className="mt-2 text-muted">{sent.held ? r.high.textPhoto : r.high.text}</p>

              <AnimatePresence initial={false}>{sent.google && googleOpen && googleStep}</AnimatePresence>

              <motion.div layout="position">
                {!sent.held && (
                  <a href="#opinie" className="btn btn-soft btn-block mt-5">
                    {r.high.see}
                    <Icon name="chevronDown" size={18} />
                  </a>
                )}
                {(!sent.google || !googleOpen) && quietGoogle(r.high.google)}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
