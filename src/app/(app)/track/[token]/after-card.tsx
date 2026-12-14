"use client";
/**
 * The card that rises on the tracking page when the order has arrived: a tip for the driver (the
 * team, for a pickup) and a quick rating. Everything answers where the finger is: the chip that was
 * tapped fills, the button turns into the thanks, the stars into the line that says it was sent.
 *
 * The tip goes through /api/tips with the tracking token (lib/tips.ts startOrderTip): Stripe sends
 * the guest away and back to this page; without a payment provider the payment is simulated and the
 * card says so. The rating goes through /api/reviews with the same token, so the review is tied to
 * this order. Which part comes first: the tip when the order was paid at the door and nothing was
 * added before, else the rating.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useI18n } from "@/components/i18n";
import { markRated } from "@/components/order/active-order";
import { fill } from "@/components/order/text";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { StarInput, Stars } from "@/components/ui/stars";
import type { AfterView } from "@/lib/after";
import { api } from "@/lib/use-live";

const spring = { type: "spring", stiffness: 420, damping: 32 } as const;
const swap = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } } as const;

type Props = {
  token: string;
  code: string;
  after: AfterView;
  pickup: boolean;
  /** first name of the driver who brought it */
  driver?: string;
  /** the order arrived while the page was open: the card rises */
  rise: boolean;
  /** back from the payment page of a tip */
  returned?: "ok" | "pending" | "failed";
  /** something in the card grew (another amount, the comment): the phone's sheet opens so it fits */
  onGrow: () => void;
  /** ask the server again (the tip or the rating has changed) */
  refresh: () => Promise<unknown>;
};

/** "12,50" / "12.5" / "12" → grosze; NaN when it is not an amount */
const grosze = (raw: string) => (/^\d{1,4}([.,]\d{0,2})?$/.test(raw.trim()) ? Math.round(Number(raw.trim().replace(",", ".")) * 100) : NaN);

export function AfterCard({ token, code, after, pickup, driver, rise, returned, onGrow, refresh }: Props) {
  const { d, money, locale } = useI18n();
  const A = d.track.after;
  const opened = useRef(0);
  useEffect(() => {
    opened.current = Date.now();
  }, []);

  /* ── the tip ── */
  const [pick, setPick] = useState<number | "other">(after.presets[1] ?? after.presets[0]);
  const [typed, setTyped] = useState("");
  const [paying, setPaying] = useState(false);
  const [tipNote, setTipNote] = useState<string | null>(returned === "failed" ? A.failed : returned === "pending" ? A.pending : null);
  const amount = pick === "other" ? grosze(typed) : pick;
  const inRange = Number.isFinite(amount) && amount >= after.min && amount <= after.max;
  const tipped = after.tipped;
  const thanks = pickup || !driver ? fill(pickup ? A.thanksTeam : A.thanksDriver, { amount: money(tipped) }) : fill(A.thanksNamed, { name: driver, amount: money(tipped) });

  const giveTip = async () => {
    if (!inRange || paying) return;
    setPaying(true);
    setTipNote(null);
    try {
      const r = await api<{ url?: string; paid?: boolean }>("/api/tips", { order: token, amount, locale, simulate: after.demo ? "card" : undefined });
      if (r.url) {
        window.location.href = r.url;
        return;
      }
      await refresh();
    } catch {
      setTipNote(A.failed);
    }
    setPaying(false);
  };

  /* ── the rating ── */
  const [rating, setRating] = useState(0);
  const [words, setWords] = useState("");
  const [sending, setSending] = useState(false);
  const [rateNote, setRateNote] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const rated = sent ?? after.rated;
  const needWords = rating > 0 && rating < after.wordsBelow;
  const canSend = rating > 0 && (!needWords || words.trim().length >= 3) && !sending;

  const sendRating = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    setSending(true);
    setRateNote(null);
    try {
      // the reviews endpoint ignores sends faster than a person: the card has been open a while by now
      await api("/api/reviews", { rating, text: words.trim() || undefined, locale, source: "order", order: token, elapsed: Math.max(3000, Date.now() - opened.current) });
      setSent(rating);
      markRated(code);
      void refresh();
    } catch (err) {
      setRateNote((err as Error).message === "limit" ? A.limit : A.rateFailed);
    }
    setSending(false);
  };

  // decided once: the parts do not swap places under the finger after a tip
  const [tipFirst] = useState(() => after.inPerson && after.included === 0 && tipped === 0);

  const tipPart = (
    <section key="tip" className="trk-after-part" aria-labelledby="trk-tip">
      <h2 id="trk-tip" className="trk-after-h">
        <span>{pickup ? A.tipTeam : A.tipDriver}</span>
        {!pickup && driver && <span className="trk-after-who">{driver}</span>}
      </h2>
      <AnimatePresence mode="wait" initial={false}>
        {after.included > 0 && tipped === 0 ? (
          <motion.p key="included" {...swap} className="trk-after-done">
            <Icon name="heart" size={19} className="shrink-0" /> {fill(A.included, { amount: money(after.included) })}
          </motion.p>
        ) : tipped > 0 ? (
          <motion.p key="thanks" {...swap} className="trk-after-done">
            <Icon name="check" size={19} className="shrink-0" /> {thanks}
          </motion.p>
        ) : (
          <motion.div key="give" {...swap}>
            <p className="trk-after-sub is-extra">{pickup ? A.toTeam : driver ? fill(A.toDriverNamed, { name: driver }) : A.toDriver}</p>
            <div role="radiogroup" aria-label={pickup ? A.tipTeam : A.tipDriver} className="trk-chips">
              {[...after.presets, "other" as const].map((p) => {
                const on = pick === p;
                return (
                  <motion.button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className={`trk-chip ${on ? "is-on" : ""}`}
                    whileTap={{ scale: 0.92 }}
                    transition={spring}
                    onClick={() => {
                      setPick(p);
                      if (p === "other") onGrow();
                    }}
                  >
                    {on && <motion.span layoutId="trk-chip" className="trk-chip-fill" transition={spring} />}
                    <span className="relative tnum">{p === "other" ? A.other : money(p)}</span>
                  </motion.button>
                );
              })}
            </div>
            <AnimatePresence initial={false}>
              {pick === "other" && (
                <motion.label key="typed" className="trk-typed" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
                  <span className="sr-only">{A.amount}</span>
                  <input className="input tnum" inputMode="decimal" autoComplete="off" enterKeyHint="done" placeholder={A.amount} value={typed} autoFocus onChange={(e) => setTyped(e.target.value.replace(/[^\d.,]/g, "").slice(0, 7))} />
                  <span aria-hidden className="trk-typed-unit">zł</span>
                </motion.label>
              )}
            </AnimatePresence>
            {pick === "other" && typed && !inRange && <p className="trk-after-sub">{fill(A.range, { min: money(after.min), max: money(after.max) })}</p>}
            <motion.button type="button" className="btn btn-block trk-after-btn" disabled={!inRange || paying} onClick={giveTip} whileTap={{ scale: 0.97 }}>
              {paying ? <Dots /> : fill(A.give, { amount: inRange ? money(amount) : "" }).trim()}
            </motion.button>
            {after.demo && <p className="trk-after-fine">{A.demo}</p>}
            {tipNote && (
              <p role="status" className="trk-after-sub">
                {tipNote}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );

  const ratePart = (
    <section key="rate" className="trk-after-part" aria-labelledby="trk-rate">
      <h2 id="trk-rate" className="trk-after-h">
        <span>{A.rate}</span>
      </h2>
      <AnimatePresence mode="wait" initial={false}>
        {rated ? (
          <motion.p key="rated" {...swap} className="trk-after-done">
            <Stars value={rated} size={17} className="text-accent-2" /> {rated < after.wordsBelow ? A.ratedLow : A.rated}
          </motion.p>
        ) : (
          <motion.form key="stars" {...swap} onSubmit={sendRating} noValidate>
            <div className="trk-stars">
              <StarInput
                value={rating}
                onChange={(v) => {
                  if (!rating) onGrow();
                  setRating(v);
                }}
                size={34}
                label={A.rate}
              />
            </div>
            <AnimatePresence initial={false}>
              {rating > 0 && (
                <motion.div key="words" className="trk-words" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">{needWords ? A.wordsNeeded : A.words}</span>
                    <input className="input" value={words} maxLength={500} enterKeyHint="send" autoComplete="off" placeholder={needWords ? A.wordsNeeded : A.words} onChange={(e) => setWords(e.target.value)} />
                  </label>
                  <motion.button type="submit" className="btn trk-send" disabled={!canSend} aria-label={A.send} whileTap={{ scale: 0.92 }}>
                    {sending ? <Dots /> : <Icon name="send" size={19} />}
                  </motion.button>
                </motion.div>
              )}
            </AnimatePresence>
            {rateNote && (
              <p role="status" className="trk-after-sub">
                {rateNote}
              </p>
            )}
          </motion.form>
        )}
      </AnimatePresence>
    </section>
  );

  return (
    <motion.div data-theme="paper" className="trk-after" initial={rise ? { opacity: 0, y: 56, scale: 0.96 } : false} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 24, mass: 0.9 }}>
      {tipFirst ? [tipPart, <hr key="hr" className="trk-after-hr" />, ratePart] : [ratePart, <hr key="hr" className="trk-after-hr" />, tipPart]}
    </motion.div>
  );
}
