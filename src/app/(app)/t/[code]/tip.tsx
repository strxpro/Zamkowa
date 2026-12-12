"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { fill } from "@/components/reviews/format";
import { StarInput } from "@/components/ui/stars";
import { Logo } from "@/components/site/logo";
import { Mascot, type Mood } from "@/components/site/mascot";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { locales, localeTags } from "@/lib/i18n";
import type { Accent, TipCard } from "@/lib/types";
import { api } from "@/lib/use-live";

export type TipPerson = { id: string; name: string; role: string; avatar?: string; accent: Accent; percent: number };
export type TipView = {
  code: string;
  design: TipCard["design"];
  mode: TipCard["mode"];
  /** who the tip goes to, with whole percentages that add up to 100 */
  people: TipPerson[];
  /** grosze */
  presets: number[];
  min: number;
  max: number;
  /** no payment provider configured: the payment is simulated and says so */
  demo: boolean;
  thanks: string;
  /** set when the guest comes back from a finished payment */
  paid?: { amount: number; demo: boolean };
  notice?: "failed" | "pending";
};

const MESSAGE_MAX = 240;
const stage = { type: "spring" as const, stiffness: 210, damping: 28 };
const pop = { type: "spring" as const, stiffness: 520, damping: 13 };
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "dec", "0", "back"] as const;

/** "12,5" typed on the keypad → 1250 grosze */
const toGrosze = (typed: string) => {
  const [int = "", dec = ""] = typed.split(",");
  return Number(int || "0") * 100 + Number(dec.padEnd(2, "0").slice(0, 2) || "0");
};

/**
 * A person's photo or initials. `solo` (one person on the coloured stage) inverts the stage's own
 * colours, so the disc stands out on every design; in a stack each person keeps their accent colour.
 */
function Face({ person, size, solo = false }: { person: TipPerson; size: number; solo?: boolean }) {
  const initials = person.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  if (person.avatar) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={person.avatar} alt="" width={size} height={size} className={`shrink-0 rounded-full object-cover ring-4 ${solo ? "ring-fg/85" : "ring-bg"}`} style={{ width: size, height: size }} />;
  }
  return (
    <span
      aria-hidden="true"
      className={`display grid shrink-0 place-items-center rounded-full ring-4 ${solo ? "bg-fg text-bg ring-fg/25" : "text-paper ring-bg"}`}
      style={{ width: size, height: size, fontSize: size * 0.46, ...(solo ? {} : { background: `var(--c-${person.accent})`, boxShadow: "inset 0 0 0 2.5px rgb(255 255 255 / 0.3)" }) }}
    >
      {initials}
    </span>
  );
}

/**
 * The whole tip page. One coloured "stage" (the card's design) says who the tip is for; under it the
 * amount, an optional rating and a few words; the pay button stays within thumb reach. After the
 * payment the stage grows to fill the screen and turns into the thank-you.
 */
export function TipScreen({ view }: { view: TipView }) {
  const { d, locale, money } = useI18n();
  const tx = d.tips;
  const toast = useToast();
  const reduce = useReducedMotion();

  const [paid, setPaid] = useState(view.paid ?? null);
  const [preset, setPreset] = useState<number | null>(view.presets[1] ?? view.presets[0] ?? null);
  /** null = a preset is chosen; a string = what has been typed on the keypad so far */
  const [typed, setTyped] = useState<string | null>(view.presets.length ? null : "");
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [method, setMethod] = useState<"blik" | "card">("blik");
  const [blik, setBlik] = useState("");
  const [cardNo, setCardNo] = useState("");
  const [cardExp, setCardExp] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [mood, setMood] = useState<Mood>("happy");
  const scanned = useRef(false);

  const amount = typed !== null ? toGrosze(typed) : (preset ?? 0);
  const valid = amount >= view.min && amount <= view.max;
  const range = fill(tx.range, { min: money(view.min), max: money(view.max) });
  const problem = amount > view.max ? fill(tx.tooHigh, { max: money(view.max) }) : typed !== null && amount > 0 && amount < view.min ? fill(tx.tooLow, { min: money(view.min) }) : "";

  // "zł" / "PLN" the way this language writes it, shown small next to the big number
  const currency = useMemo(() => new Intl.NumberFormat(localeTags[locale], { style: "currency", currency: "PLN" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? "zł", [locale]);
  const readout = typed !== null ? (typed === "" ? "0" : typed.replace(",", tx.keypad.comma)) : ((preset ?? 0) / 100).toLocaleString(localeTags[locale], { minimumFractionDigits: (preset ?? 0) % 100 ? 2 : 0 });

  // one scan per visit: the server keeps a short cookie, so a refresh or the way back from the bank does not count
  useEffect(() => {
    if (scanned.current || view.paid || view.notice) return;
    scanned.current = true;
    void api("/api/tips/scan", { code: view.code }).catch(() => {});
  }, [view.code, view.paid, view.notice]);

  useEffect(() => {
    if (view.notice) toast(view.notice === "pending" ? tx.pending : tx.failed, { tone: view.notice === "pending" ? "info" : "bad", icon: view.notice === "pending" ? "clock" : "alert" });
    // shown once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // thank-you: the knight jumps for joy, then keeps waving
  useEffect(() => {
    if (!paid) return;
    window.scrollTo({ top: 0 });
    setMood("happy");
    const id = setTimeout(() => setMood("wave"), 1300);
    return () => clearTimeout(id);
  }, [paid]);

  const press = useCallback((key: string) => {
    setTyped((cur) => {
      const s = cur ?? "";
      if (key === "back") return s.slice(0, -1);
      if (key === "dec") return s.includes(",") ? s : `${s || "0"},`;
      const [int, dec] = s.split(",");
      if (dec !== undefined) return dec.length >= 2 ? s : s + key;
      if (int === "0") return key;
      return int.length >= 3 ? s : s + key;
    });
  }, []);

  // a real keyboard works too while the keypad is open (not while a text field has the focus)
  useEffect(() => {
    if (typed === null || paid || sheet) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT")) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "," || e.key === ".") press("dec");
      else if (e.key === "Backspace") press("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [typed === null, paid, sheet, press]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = (code: string) => {
    const e = tx.errors;
    toast(code === "amount" ? fill(e.amount, { min: money(view.min), max: money(view.max) }) : code === "limit" ? e.limit : code === "card" ? e.card : code === "provider" ? e.provider : e.generic, { tone: "bad" });
  };

  async function send(simulate?: "blik" | "card") {
    return api<{ tipId: string; paid?: boolean; url?: string }>("/api/tips", { code: view.code, amount, rating: rating || undefined, message: message.trim() || undefined, locale, simulate });
  }

  async function pay() {
    if (!valid || busy) return;
    if (view.demo) return setSheet(true);
    setBusy(true);
    try {
      const res = await send();
      if (res.url) window.location.assign(res.url);
      else throw new Error("generic");
    } catch (e) {
      setBusy(false);
      fail((e as Error).message);
    }
  }

  async function payDemo() {
    if (busy) return;
    setBusy(true);
    try {
      // nothing typed in the fake fields leaves this page — only which method was "used"
      await new Promise((done) => setTimeout(done, 1100));
      const res = await send(method);
      setSheet(false);
      setPaid({ amount, demo: true });
      window.history.replaceState(null, "", `?lang=${locale}&paid=${res.tipId}`);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // the owner's thank-you usually opens with "Dziękujemy!": that part becomes the headline, the rest the line under it
  const thanksParts = view.thanks.match(/^(.{2,28}?[!.])\s+(\S[\s\S]*)$/);
  const thanksTitle = thanksParts ? thanksParts[1] : tx.thanks.title;
  const thanksText = thanksParts ? thanksParts[2] : view.thanks;

  const demoReady = method === "blik" ? blik.length === 6 : cardNo.replace(/\s/g, "").length >= 12 && cardExp.length === 5 && cardCvc.length >= 3;
  const solo = view.mode === "person" && view.people.length === 1 ? view.people[0] : null;
  const split = view.mode === "pool" ? tx.equal : view.people.map((p) => `${p.name} ${p.percent}%`).join(" · ");
  const cols = view.presets.length <= 4 ? view.presets.length : view.presets.length <= 6 ? 3 : 4;
  const grid = ["", "grid-cols-1", "grid-cols-2", "grid-cols-3", "grid-cols-4"][cols];

  return (
    <div lang={locale} className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col">
      {/* ── the stage: who the tip is for → after payment, the thank-you ── */}
      <motion.header
        layout
        layoutDependency={Boolean(paid)}
        transition={reduce ? { duration: 0 } : stage}
        data-theme={view.design}
        style={{ borderBottomLeftRadius: paid ? 0 : 40, borderBottomRightRadius: paid ? 0 : 40 }}
        className={`relative z-10 flex flex-col overflow-hidden bg-bg text-fg ${paid ? "min-h-dvh" : ""}`}
      >
        <motion.div layout="position" layoutDependency={Boolean(paid)} className="flex items-center justify-between gap-3 px-5 pt-[calc(1rem+env(safe-area-inset-top))]">
          <Logo tone="mono" className="h-9 w-auto opacity-90" />
          <nav aria-label={d.common.lang.label} className="flex gap-1 rounded-full bg-fg/10 p-1">
            {locales.map((l) => (
              <a key={l} href={`?lang=${l}`} hrefLang={l} aria-current={l === locale ? "true" : undefined} className={`grid h-9 min-w-10 place-items-center rounded-full px-2 text-xs font-bold uppercase tracking-wider transition-colors ${l === locale ? "bg-fg text-bg" : "text-fg/75"}`}>
                {l}
              </a>
            ))}
          </nav>
        </motion.div>

        <AnimatePresence mode="popLayout" initial={false}>
          {!paid ? (
            <motion.div key="who" layout="position" layoutDependency={Boolean(paid)} exit={{ opacity: 0, scale: 0.92 }} transition={{ duration: 0.2 }} className="px-5 pb-9 pt-7">
              {solo ? (
                <>
                  <motion.div initial={reduce ? false : { scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 17 }} className="w-fit">
                    <Face person={solo} size={88} solo />
                  </motion.div>
                  <p className="eyebrow mt-5 text-muted">{tx.eyebrow}</p>
                  <h1 className="display mt-1.5 break-words text-[4.4rem] leading-[0.9]">{solo.name}</h1>
                  {solo.role && <p className="mt-2.5 text-lg text-muted">{solo.role}</p>}
                </>
              ) : (
                <>
                  <div className="flex items-center pl-1.5">
                    {view.people.slice(0, 5).map((p, i) => (
                      <motion.div key={p.id} initial={reduce ? false : { scale: 0.4, opacity: 0, x: -12 }} animate={{ scale: 1, opacity: 1, x: 0 }} transition={{ type: "spring", stiffness: 300, damping: 18, delay: i * 0.06 }} className="-ml-3.5 first:ml-0" style={{ zIndex: 10 - i }}>
                        <Face person={p} size={60} />
                      </motion.div>
                    ))}
                    {view.people.length > 5 && <span className="tnum -ml-3.5 grid size-[60px] place-items-center rounded-full bg-fg/15 font-bold ring-4 ring-bg">+{view.people.length - 5}</span>}
                  </div>
                  <p className="eyebrow mt-5 text-muted">{tx.eyebrow}</p>
                  <h1 className="display mt-1.5 text-[3.1rem] leading-[0.92]">{tx.team}</h1>
                  <p className="mt-3 text-lg leading-snug text-muted">{split}</p>
                </>
              )}
            </motion.div>
          ) : (
            <motion.div key="thanks" layout="position" layoutDependency={Boolean(paid)} className="flex flex-1 flex-col items-center px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4 text-center">
              <div className="flex flex-1 flex-col items-center justify-center">
                <motion.div initial={reduce ? false : { scale: 0.3, y: 80, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 170, damping: 13, delay: 0.1 }} className="relative w-44">
                  <span aria-hidden="true" className="absolute inset-x-1 bottom-1 top-6 rounded-full bg-fg/10" />
                  <div className="relative">
                    <Mascot mood={mood} />
                  </div>
                </motion.div>
                <motion.h1 initial={reduce ? false : { y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 18, delay: 0.22 }} className="display mt-5 text-[4rem] leading-[0.9]">
                  <em>{thanksTitle}</em>
                </motion.h1>
                <motion.p initial={reduce ? false : { y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 22, delay: 0.32 }} className="lead mt-4 max-w-xs">
                  {thanksText}
                </motion.p>
                <motion.p initial={reduce ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...pop, delay: 0.5 }} className="mt-6 inline-flex items-center gap-3 rounded-full bg-accent py-2 pl-4 pr-5 text-on-accent">
                  <Icon name="heart" size={20} />
                  <span className="text-sm font-semibold">{tx.thanks.amount}</span>
                  <span className="display tnum text-2xl leading-none">{money(paid.amount)}</span>
                </motion.p>
                {paid.demo && (
                  <p className="mt-4 flex max-w-xs items-start gap-2 text-left text-sm text-muted">
                    <Icon name="info" size={16} className="mt-0.5 shrink-0" />
                    {tx.thanks.demo}
                  </p>
                )}
              </div>

              <motion.div initial={reduce ? false : { y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 180, damping: 22, delay: 0.7 }} className="mt-8 w-full rounded-[1.75rem] bg-fg/10 p-5 text-left">
                <p className="display t-3">{tx.thanks.reviewTitle}</p>
                <p className="mt-1.5 text-muted">{tx.thanks.reviewText}</p>
                <a href={`/${locale}/opinie?s=tip`} className="btn btn-block mt-4">
                  <Icon name="star" size={18} />
                  {tx.thanks.review}
                </a>
              </motion.div>
              <a href={`?lang=${locale}`} className="mt-3 grid min-h-11 place-items-center px-4 text-sm font-semibold text-muted underline-offset-4 hover:underline">
                {tx.thanks.again}
              </a>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.header>

      {/* ── amount, rating, a word for the team ── */}
      <AnimatePresence mode="popLayout" initial={false}>
        {!paid && (
          <motion.main key="form" exit={{ opacity: 0, y: 80 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className="flex-1 px-5 pb-40 pt-6">
            {view.demo && (
              <p className="mb-5 flex items-center gap-2.5 rounded-2xl bg-saffron/25 px-4 py-3 text-sm font-semibold">
                <Icon name="info" size={18} className="shrink-0" />
                {tx.demo.badge}
              </p>
            )}

            <h2 className="display t-3">{tx.amountTitle}</h2>

            <div className="mt-3 flex h-[5.5rem] items-end gap-2 overflow-hidden" aria-live="polite">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={typed !== null ? "typed" : `p${preset}`}
                  initial={reduce ? false : { y: 44, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -44, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 380, damping: 26 }}
                  className={`display tnum text-[5.6rem] leading-[0.82] ${typed === "" ? "text-fg/30" : ""}`}
                >
                  {readout}
                  {typed !== null && <motion.span aria-hidden="true" animate={{ opacity: [1, 1, 0, 0] }} transition={{ duration: 1.1, repeat: Infinity, times: [0, 0.5, 0.5, 1] }} className="ml-1 inline-block h-[0.72em] w-[3px] translate-y-[-0.04em] rounded-full bg-accent align-baseline" />}
                </motion.span>
              </AnimatePresence>
              <span className="display pb-1 text-3xl text-muted">{currency}</span>
            </div>
            <p className={`mt-2 min-h-6 text-sm font-semibold ${problem ? "text-accent" : "text-muted"}`}>{problem || (typed !== null ? range : "")}</p>

            {view.presets.length > 0 && (
              <div role="radiogroup" aria-label={tx.presets} className={`mt-2 grid gap-2 ${grid}`}>
                {view.presets.map((p) => {
                  const on = typed === null && preset === p;
                  return (
                    <motion.button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        setTyped(null);
                        setPreset(p);
                      }}
                      whileTap={{ scale: 0.88 }}
                      animate={{ scale: on ? 1.05 : 1 }}
                      transition={pop}
                      className={`relative h-16 rounded-[1.25rem] transition-colors ${on ? "text-on-accent" : "bg-fg/8 text-fg"}`}
                    >
                      {on && <motion.span layoutId="tip-pick" className="absolute inset-0 rounded-[1.25rem] bg-accent" transition={{ type: "spring", stiffness: 420, damping: 30 }} />}
                      <span className="display tnum relative text-[1.45rem]">{money(p)}</span>
                    </motion.button>
                  );
                })}
              </div>
            )}

            <motion.button
              type="button"
              aria-expanded={typed !== null}
              onClick={() => setTyped((cur) => (cur === null ? "" : view.presets.length ? null : cur))}
              whileTap={{ scale: 0.97 }}
              className={`relative mt-2 flex h-14 w-full items-center justify-center gap-2.5 rounded-[1.25rem] font-semibold transition-colors ${typed !== null ? "text-on-accent" : "bg-fg/8"}`}
            >
              {typed !== null && <motion.span layoutId="tip-pick" className="absolute inset-0 rounded-[1.25rem] bg-accent" transition={{ type: "spring", stiffness: 420, damping: 30 }} />}
              <span className="relative inline-flex items-center gap-2.5">
                <Icon name="edit" size={18} />
                {tx.other}
              </span>
            </motion.button>

            <AnimatePresence initial={false}>
              {typed !== null && (
                <motion.div key="pad" initial={reduce ? false : { opacity: 0, y: -14, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ type: "spring", stiffness: 380, damping: 30 }} className="mt-2 grid grid-cols-3 gap-2">
                  {KEYS.map((k) => (
                    <motion.button
                      key={k}
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      transition={{ type: "spring", stiffness: 600, damping: 24 }}
                      onClick={() => press(k)}
                      aria-label={k === "back" ? tx.keypad.back : k === "dec" ? tx.keypad.comma : k}
                      className="display tnum grid h-14 select-none place-items-center rounded-[1.1rem] bg-card text-[1.7rem] shadow-[inset_0_0_0_1.5px_var(--line)] active:bg-fg/8"
                    >
                      {k === "back" ? <Icon name="arrow" size={22} className="rotate-180" /> : k === "dec" ? tx.keypad.comma : k}
                    </motion.button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            <motion.div layout="position" transition={{ type: "spring", stiffness: 380, damping: 32 }}>
              <hr className="hairline my-7" />
              <h2 className="flex items-baseline justify-between gap-3">
                <span className="display t-4">{tx.rateTitle}</span>
                <span className="text-sm text-muted">{tx.optional}</span>
              </h2>
              <div className="mt-2">
                <StarInput value={rating} onChange={(v) => setRating((cur) => (cur === v ? 0 : v))} size={40} labels={tx.stars} label={tx.rateTitle} />
              </div>

              <label className="field mt-3">
                <span className="flex items-baseline justify-between gap-3">
                  <span>
                    {tx.message}
                    <span className="font-normal"> · {tx.optional}</span>
                  </span>
                  {message.length > MESSAGE_MAX - 60 && (
                    <span className="tnum font-normal">
                      {message.length} / {MESSAGE_MAX}
                    </span>
                  )}
                </span>
                <textarea className="input" rows={2} maxLength={MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={tx.messagePlaceholder} />
              </label>
            </motion.div>
          </motion.main>
        )}
      </AnimatePresence>

      {/* ── the one main action, within thumb reach ── */}
      <AnimatePresence initial={false}>
        {!paid && (
          <motion.div key="pay" exit={{ y: 140, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="pointer-events-none fixed inset-x-0 bottom-0 z-30">
            <div className="pointer-events-auto mx-auto w-full max-w-md bg-gradient-to-t from-bg from-65% to-transparent px-5 pb-[calc(0.9rem+env(safe-area-inset-bottom))] pt-8">
              <button type="button" className="btn btn-lg btn-block" disabled={!valid || busy} onClick={pay}>
                {busy && !sheet ? (
                  <>
                    <Dots /> {tx.redirecting}
                  </>
                ) : valid ? (
                  <>
                    <Icon name="heart" size={20} />
                    {fill(tx.pay, { amount: money(amount) })}
                  </>
                ) : (
                  tx.payPick
                )}
              </button>
              <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-xs font-medium text-muted">
                <Icon name={view.demo ? "info" : "card"} size={14} />
                {view.demo ? tx.demo.badge : tx.secure}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── demo mode: a payment sheet that only pretends ── */}
      <Sheet
        open={sheet}
        onClose={() => !busy && setSheet(false)}
        title={tx.demo.title}
        size="sm"
        footer={
          <button type="button" className="btn btn-lg btn-block" disabled={!demoReady || busy} onClick={payDemo}>
            {busy ? (
              <>
                <Dots /> {tx.demo.processing}
              </>
            ) : (
              fill(tx.demo.pay, { amount: money(amount) })
            )}
          </button>
        }
      >
        <p className="flex items-center gap-2.5 rounded-2xl bg-saffron/25 px-4 py-3 text-sm font-semibold">
          <Icon name="info" size={18} className="shrink-0" />
          {tx.demo.badge}
        </p>
        <div className="mt-4 flex justify-center">
          <Segmented
            value={method}
            onChange={setMethod}
            options={[
              { value: "blik", label: tx.demo.blik },
              {
                value: "card",
                label: (
                  <>
                    <Icon name="card" size={18} /> {tx.demo.card}
                  </>
                ),
              },
            ]}
          />
        </div>
        <AnimatePresence mode="wait" initial={false}>
          {method === "blik" ? (
            <motion.div key="blik" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.18 }} className="mt-5">
              <label className="field">
                <span>{tx.demo.blikCode}</span>
                <input className="input display tnum h-[4.5rem] text-center text-4xl tracking-[0.28em]" inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={6} placeholder="000000" value={blik} onChange={(e) => setBlik(e.target.value.replace(/\D/g, "").slice(0, 6))} />
                <small className="text-sm text-muted">{tx.demo.blikHint}</small>
              </label>
            </motion.div>
          ) : (
            <motion.div key="card" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.18 }} className="mt-5 grid grid-cols-2 gap-3">
              <label className="field col-span-2">
                <span>{tx.demo.cardNumber}</span>
                <input
                  className="input tnum"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0000 0000 0000 0000"
                  value={cardNo}
                  onChange={(e) =>
                    setCardNo(
                      e.target.value
                        .replace(/\D/g, "")
                        .slice(0, 16)
                        .replace(/(.{4})(?=.)/g, "$1 "),
                    )
                  }
                />
              </label>
              <label className="field">
                <span>{tx.demo.cardExp}</span>
                <input
                  className="input tnum"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="12/29"
                  value={cardExp}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "").slice(0, 4);
                    setCardExp(v.length > 2 ? `${v.slice(0, 2)}/${v.slice(2)}` : v);
                  }}
                />
              </label>
              <label className="field">
                <span>{tx.demo.cardCvc}</span>
                <input className="input tnum" inputMode="numeric" autoComplete="off" placeholder="000" value={cardCvc} onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, "").slice(0, 4))} />
              </label>
              <small className="col-span-2 text-sm text-muted">{tx.demo.cardHint}</small>
            </motion.div>
          )}
        </AnimatePresence>
      </Sheet>
    </div>
  );
}
