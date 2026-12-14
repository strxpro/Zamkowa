"use client";
/**
 * The ordering screen, in one of two orders, chosen when the page opens and kept while it is open:
 *   - with something in the basket ("Do kasy" from the basket sheet, "Zamów" from the dock): the
 *     basket (lines, the bill, "Może coś jeszcze?") and the till first, the whole menu under them;
 *   - with an empty basket: the menu with the basket riding along, then the till.
 * On a phone the basket also rides as a button at the bottom (it unfolds into the order and its pay
 * button) whenever neither the basket nor the till is on screen; on a wide screen it is a column.
 * The till asks in three steps — where and when, who, how to pay — one at a time. Every number shown here comes
 * from computeQuote() (pricing.ts); the server runs the same function again on its own data
 * before it saves anything. What the guest types is kept in the browser (zk_checkout).
 */
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { useMascot } from "@/components/mascot/context";
import { Mark } from "@/components/ui/mark";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { TimeBoxes, type TimeOption } from "@/components/ui/time-boxes";
import { useToast } from "@/components/ui/toast";
import type { PaymentMethod } from "@/lib/types";
import { addDays, local, prettyPhone, telHref } from "@/lib/util";
import { rememberOrder } from "./active-order";
import { AddressBlock, BAD, type Address } from "./address";
import { Totals } from "./basket";
import { BasketDock } from "./basket-dock";
import { useCart } from "./cart";
import { BasketContent } from "./cart-sheet";
import { useCartUi, useLocalCart } from "./cart-ui";
import { cartView } from "./cart-view";
import { StepBar, StepRail } from "./checkout";
import { DemoPaySheet } from "./demo-pay";
import { MenuList, type MenuGroup } from "./menu-list";
import { computeQuote, emailOk, orderErrorCodes, paymentIcon, phoneOk, TIP_CHOICES, type OrderErrorCode, type OrderSettings, type OrderType } from "./pricing";
import { Suggestions } from "./suggestions";
import { fill } from "./text";

type Saved = { type?: OrderType; street?: string; city?: string; addrNote?: string; lat?: number | null; lng?: number | null; name?: string; phone?: string; email?: string; pay?: PaymentMethod; note?: string };
const STORE = "zk_checkout";
const HARD_STOPS: OrderErrorCode[] = ["paused", "delivery_off", "pickup_off", "closed", "too_late"];

/** What the till asks for, step by step, in the order it stands on the screen. */
type Field = "street" | "city" | "pin" | "time" | "name" | "phone" | "email" | "payment";
const FIELDS: Field[][] = [["street", "city", "pin", "time"], ["name", "phone", "email"], ["payment"]];
const STEP_OF = Object.fromEntries(FIELDS.flatMap((fs, i) => fs.map((f) => [f, i]))) as Record<Field, number>;
const LAST = FIELDS.length - 1;

export function OrderPage({ settings: base, groups, online, now: serverNow, filled }: { settings: OrderSettings; groups: MenuGroup[]; online: "stripe" | "demo"; now: number; /** the basket cookie says there is something in the basket: open with the basket and the till */ filled: boolean }) {
  const { d, t, money, href, locale } = useI18n();
  const o = d.order;
  const cart = useCart();
  const basket = useCartUi();
  const toast = useToast();
  const router = useRouter();
  const mascot = useMascot();

  /* ── what the kitchen switched a moment ago (pause, delay) without waiting for a page refresh ── */
  const [live, setLive] = useState<Pick<OrderSettings, "delivery" | "pickup"> | null>(null);
  const settings = useMemo(() => (live ? { ...base, ...live } : base), [base, live]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/orders/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "pickup", lines: [] }) })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { delivery?: OrderSettings["delivery"]; pickup?: OrderSettings["pickup"] } | null) => {
          if (alive && j?.delivery && j.pickup) setLive({ delivery: j.delivery, pickup: j.pickup });
        })
        .catch(() => {});
    void load();
    const id = setInterval(() => document.visibilityState === "visible" && void load(), 25000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  /* ── which order the page is in: decided by the server from the basket's cookie, checked once the saved basket is read, then kept ── */
  const [checkout, setCheckout] = useState(filled);
  const decided = useRef(false);
  useEffect(() => {
    if (!cart.ready || decided.current) return;
    decided.current = true;
    setCheckout(cart.count > 0);
  }, [cart.ready, cart.count]);

  /* ── the clock (first paint uses the server's, so the HTML matches) ── */
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);

  /* ── the form ── */
  const [type, setType] = useState<OrderType>(base.delivery.enabled || !base.pickup.enabled ? "delivery" : "pickup");
  const [addr, setAddr] = useState<Address>({ street: "", city: base.contact.city, note: "", lat: null, lng: null });
  const [when, setWhen] = useState("asap");
  const [later, setLater] = useState(false);
  const [who, setWho] = useState({ name: "", phone: "", email: "" });
  const [pay, setPay] = useState<PaymentMethod | null>(null);
  const [tip, setTip] = useState(0);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [fail, setFail] = useState<OrderErrorCode | null>(null);
  const [demoPay, setDemoPay] = useState(false);
  const [restored, setRestored] = useState(false);

  /* ── the till's steps ── */
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  /** steps whose fields have been checked once: their mistakes are shown from then on */
  const [tried, setTried] = useState<boolean[]>(() => FIELDS.map(() => false));
  const [panel, setPanel] = useState(false);
  const [flag, setFlag] = useState<{ field: Field; at: number } | null>(null);

  // what the guest typed last time (never the basket: the cart keeps that itself)
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) ?? "{}") as Saved;
      if (s.type === "delivery" || s.type === "pickup") setType(s.type);
      setAddr((a) => ({ street: s.street ?? a.street, city: s.city || a.city, note: s.addrNote ?? a.note, lat: typeof s.lat === "number" ? s.lat : null, lng: typeof s.lng === "number" ? s.lng : null }));
      setWho((w) => ({ name: s.name ?? w.name, phone: s.phone ?? w.phone, email: s.email ?? w.email }));
      if (s.pay) setPay(s.pay);
      if (typeof s.note === "string") setNote(s.note);
    } catch {}
    setRestored(true);
  }, []);
  const saved = useCallback((): Saved => ({ type, street: addr.street, city: addr.city, addrNote: addr.note, lat: addr.lat, lng: addr.lng, name: who.name, phone: who.phone, email: who.email, pay: pay ?? undefined, note: note || undefined }), [type, addr, who, pay, note]);
  useEffect(() => {
    if (restored) localStorage.setItem(STORE, JSON.stringify(saved()));
  }, [restored, saved]);

  /* ── numbers ── */
  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const quote = useMemo(() => computeQuote({ type, lines: cart.lines, lat: addr.lat, lng: addr.lng, tip }, settings, items, now), [type, cart.lines, addr.lat, addr.lng, tip, settings, items, now]);
  const win = quote.window;
  const located = typeof addr.lat === "number" && typeof addr.lng === "number";
  const methods = settings.delivery.payments;
  const paused = settings.delivery.paused;
  const zones = settings.delivery.zones;

  // keep the choices valid when the day moves on (a slot passes, a payment method is switched off)
  useEffect(() => {
    const wantSlot = later || !win.asap;
    if (wantSlot && win.slots.length) {
      if (!win.slots.some((s) => s.time === when)) setWhen(win.slots[0].time);
    } else if (when !== "asap") setWhen("asap");
    if (later && !win.slots.length) setLater(false);
  }, [win.asap, win.slots, later, when]);
  useEffect(() => {
    // after the saved choice is back: otherwise the first method would overwrite it
    if (!restored || !methods.length) return;
    if (!pay || !methods.includes(pay)) setPay(methods[0]);
  }, [restored, methods, pay]);
  // the hour | minute boxes show exactly the times computeQuote() offers; the server checks the same list again
  const slotLine = type === "delivery" ? o.when.lineDelivery : o.when.linePickup;
  const slotOptions = useMemo<TimeOption[]>(() => win.slots.map((s) => ({ time: s.time, ok: true, note: fill(slotLine, { time: s.time }) })), [win.slots, slotLine]);
  // one kind of order may be switched off: move to the one that works
  useEffect(() => {
    if (type === "delivery" && !settings.delivery.enabled && settings.pickup.enabled) setType("pickup");
    if (type === "pickup" && !settings.pickup.enabled && settings.delivery.enabled) setType("delivery");
  }, [type, settings.delivery.enabled, settings.pickup.enabled]);
  // a pickup has no driver to tip
  useEffect(() => {
    if (type === "pickup" && tip) setTip(0);
  }, [type, tip]);

  const bad: Record<Field, boolean> = {
    street: type === "delivery" && addr.street.trim().length < 2,
    city: type === "delivery" && addr.city.trim().length < 2,
    pin: type === "delivery" && (!located || !quote.zone),
    time: when !== "asap" && !win.slots.some((s) => s.time === when),
    name: who.name.trim().length < 2,
    phone: !phoneOk(who.phone),
    email: who.email.trim() !== "" && !emailOk(who.email),
    payment: !pay || !methods.includes(pay),
  };
  const show = (k: Field) => tried[STEP_OF[k]] && bad[k];
  const hardStop = quote.problems.find((p) => HARD_STOPS.includes(p));
  const empty = quote.lines.length === 0;
  const amount = money(quote.total);
  const payLabel = fill(pay === "online" ? o.cta.pay : o.cta.order, { amount });
  const fieldLabel: Record<Field, string> = { street: o.address.street, city: o.address.city, pin: o.checkout.field.pin, time: o.checkout.field.time, name: d.common.form.name, phone: d.common.form.phone, email: d.common.form.email, payment: o.checkout.field.payment };

  /* ── moving between steps ── */
  const goTo = useCallback((i: number, scroll = true) => {
    setStep(i);
    setReached((r) => Math.max(r, i));
    // the new step starts at the top of the till (not when a field is about to be pointed at)
    if (scroll) requestAnimationFrame(() => document.getElementById("kasa")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, []);

  // a field that is empty or wrong: once its step is on screen, bring it to the middle, put the cursor in it, and let the mascot say so
  useEffect(() => {
    if (!flag) return;
    let tries = 0;
    let id = 0;
    const find = () => {
      const el = document.querySelector<HTMLElement>(`#kasa [data-field="${flag.field}"]`);
      if (!el) {
        if (tries++ < 15) id = window.setTimeout(find, 60);
        return;
      }
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const target = el.matches("input, textarea, [tabindex]") ? el : el.querySelector<HTMLElement>("input, textarea, button");
      target?.focus({ preventScroll: true });
      id = window.setTimeout(() => mascot.forgot(fieldLabel[flag.field], el), 420);
    };
    find();
    return () => clearTimeout(id);
    // `fieldLabel` and `mascot` are read when the flag is raised; the flag alone starts this
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flag]);

  const point = (field: Field) => {
    const s = STEP_OF[field];
    setTried((t) => t.map((v, i) => v || i <= s));
    setPanel(false);
    if (s !== step) goTo(s, false);
    setFlag({ field, at: Date.now() });
  };

  const next = () => {
    const missing = FIELDS[step].find((f) => bad[f]);
    if (missing) return point(missing);
    goTo(Math.min(step + 1, LAST));
  };

  /* ── sending ── */
  const send = async () => {
    setSending(true);
    setFail(null);
    let leaving = false;
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          lines: quote.lines.map((l) => ({ itemId: l.itemId, variantId: l.variantId, halfId: l.halfId, choice: l.choice, extras: l.extras, qty: l.qty, note: l.note })),
          address: type === "delivery" ? { street: addr.street.trim(), city: addr.city.trim(), note: addr.note.trim() || undefined, lat: addr.lat, lng: addr.lng } : undefined,
          when,
          customer: { name: who.name.trim(), phone: who.phone.trim(), email: who.email.trim() || undefined },
          payment: pay,
          tip: quote.tip,
          note: note.trim() || undefined,
          locale,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { token?: string; payUrl?: string; code?: string };
      if (!res.ok || !json.token) {
        const code = orderErrorCodes.find((c) => c === json.code) ?? "server";
        setFail(code);
        setDemoPay(false);
        return;
      }
      leaving = true;
      // the dock and the header lead back to this order from now on; the note belonged to this order only
      rememberOrder({ token: json.token, code: json.code ?? "", type });
      localStorage.setItem(STORE, JSON.stringify({ ...saved(), note: undefined }));
      cart.clear();
      if (json.payUrl) {
        toast(o.pay.redirect, { tone: "info", icon: "card" });
        window.location.assign(json.payUrl);
      } else router.push(`/track/${json.token}`);
    } catch {
      setFail("server");
      setDemoPay(false);
    } finally {
      // on success the button stays busy until the tracking or payment page takes over
      if (!leaving) setSending(false);
    }
  };

  /** The pay button (the till's last step, or the unfolded basket): anything missing is pointed at first. */
  const submit = () => {
    if (sending) return;
    setFail(null);
    const missing = FIELDS.flat().find((f) => bad[f]);
    if (missing) return point(missing);
    const stop = quote.problems[0];
    if (stop) {
      setFail(stop);
      const at: Field | null = stop === "no_location" || stop === "out_of_zone" ? "pin" : stop === "bad_time" ? "time" : stop === "bad_payment" ? "payment" : null;
      if (at) point(at);
      return;
    }
    if (pay === "online" && online === "demo") {
      setPanel(false);
      return setDemoPay(true);
    }
    void send();
  };

  /* ── where the till is: the phone's basket button steps aside while the till's own bar is on screen ── */
  const till = useRef<HTMLDivElement>(null);
  const basketCard = useRef<HTMLDivElement>(null);
  const [tillSeen, setTillSeen] = useState(false);
  useEffect(() => {
    const el = till.current;
    if (!el) return;
    let raf = 0;
    const check = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = window.innerHeight;
        // basket first: the button only while the menu under the till is on screen;
        // menu first: once the till is on screen, or already scrolled past (no basket button over the footer)
        if (checkout) setTillSeen((basketCard.current ?? el).getBoundingClientRect().top < h - 96 && el.getBoundingClientRect().bottom > 96);
        else setTillSeen(el.getBoundingClientRect().top < h - 96);
      });
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [checkout]);
  // the basket sheet closes first (it locks the page's scroll while it is open)
  const toCheckout = useCallback(() => setTimeout(() => document.getElementById("kasa")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60), []);
  const toMenu = useCallback(() => setTimeout(() => document.getElementById("menu")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60), []);
  const closePanel = useCallback(() => setPanel(false), []);
  const editBasket = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) return basket.show();
    // basket first: the basket stands right above the till
    if (checkout) return document.getElementById("koszyk")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setPanel(true);
  };

  /* ── the basket sheet of the site shows this page's own numbers: the same lines, the whole bill ── */
  const view = useMemo(() => cartView(quote, items, locale), [quote, items, locale]);
  useLocalCart(useMemo(() => ({ view, quote, type, located, locked: paused, toCheckout, toMenu }), [view, quote, type, located, paused, toCheckout, toMenu]));
  // the last piece left the basket while it was unfolded
  useEffect(() => {
    if (panel && cart.ready && cart.count === 0) setPanel(false);
  }, [panel, cart.ready, cart.count]);

  /* ── today's state, in words ── */
  const dayWord = (date: string) => {
    const today = local(now).date;
    return date === today ? d.common.open.today : date === addDays(today, 1) ? d.common.open.tomorrow : d.common.days.long[new Date(`${date}T12:00:00Z`).getUTCDay()];
  };
  const typicalLead = win.leadMin + (type === "delivery" && !quote.zone ? (zones[0]?.etaMin ?? 0) : 0);
  const call = (
    <a href={telHref(settings.contact.phone)} className="btn btn-ink">
      <Icon name="phone" size={18} /> {fill(o.state.call, { phone: prettyPhone(settings.contact.phone) })}
    </a>
  );
  const consent = (
    <Rich
      text={o.consent}
      parts={{
        terms: (
          <Link href={href("/regulamin")} className="font-semibold underline underline-offset-2">
            {d.common.form.terms}
          </Link>
        ),
        privacy: (
          <Link href={href("/prywatnosc")} className="font-semibold underline underline-offset-2">
            {d.common.form.privacy}
          </Link>
        ),
      }}
    />
  );
  const stopCard = hardStop ? (
    <div data-theme="paper" className="flex flex-col gap-3 rounded-[var(--r-xl)] bg-bg p-4 text-fg" role="status">
      <p className="text-lg font-semibold">{o.errors[hardStop]}</p>
      <div>{call}</div>
    </div>
  ) : null;
  const typeSwitch = (className: string) => (
    <Segmented
      className={`max-sm:flex max-sm:w-full max-sm:[&>button]:min-w-0 max-sm:[&>button]:flex-1 max-sm:[&>button]:shrink max-sm:[&>button]:px-3 ${className}`}
      value={type}
      onChange={setType}
      options={[
        { value: "delivery", label: <TypeLabel icon="scooter" text={o.type.delivery} />, disabled: !settings.delivery.enabled },
        { value: "pickup", label: <TypeLabel icon="bag" text={o.type.pickup} />, disabled: !settings.pickup.enabled },
      ]}
    />
  );
  const stepLabels = [type === "delivery" ? o.checkout.steps.delivery : o.checkout.steps.pickup, o.checkout.steps.details, o.checkout.steps.pay];

  /* ── the three steps ── */
  const whereStep = (
    <>
      <Block title={type === "delivery" ? o.address.title : o.address.pickupTitle} first>
        {settings.delivery.enabled && settings.pickup.enabled && typeSwitch("mb-5")}
        <AnimatePresence mode="popLayout" initial={false}>
          {type === "delivery" ? (
            <motion.div key="delivery" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.3 }}>
              <AddressBlock value={addr} onChange={setAddr} settings={settings} quote={quote} errors={{ street: show("street"), city: show("city"), pin: show("pin") }} onPickup={settings.pickup.enabled ? () => setType("pickup") : undefined} />
            </motion.div>
          ) : (
            <motion.div key="pickup" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.3 }} className="card flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="flex min-w-0 items-center gap-4">
                <span className="grid size-14 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
                  <Icon name="bag" size={24} />
                </span>
                <div className="min-w-0">
                  <p className="text-lg font-bold leading-tight">
                    {settings.name}, {settings.contact.street}
                  </p>
                  <p className="text-muted">
                    {settings.contact.postal} {settings.contact.city} · {o.address.pickupText}
                  </p>
                </div>
              </div>
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${settings.contact.lat},${settings.contact.lng}`} target="_blank" rel="noreferrer" className="btn btn-soft btn-sm">
                <Icon name="navigation" size={16} /> {o.address.directions}
              </a>
            </motion.div>
          )}
        </AnimatePresence>
      </Block>

      <Block title={o.when.title}>
        <div data-field="time" tabIndex={-1} className="outline-none">
          {win.asap || win.slots.length ? (
            <>
              {/* on a narrow phone the two answers share the row and may take two lines: nothing is cut off, nothing scrolls sideways */}
              <Segmented
                className="[&>button]:min-w-0 [&>button]:shrink max-[389px]:[&>button]:px-3.5"
                value={later || !win.asap ? "later" : "asap"}
                onChange={(v) => setLater(v === "later")}
                options={[
                  { value: "asap", label: <span className="whitespace-normal text-balance text-center leading-tight">{o.when.asap}</span>, disabled: !win.asap },
                  { value: "later", label: <span className="whitespace-normal text-balance text-center leading-tight">{o.when.later}</span>, disabled: !win.slots.length },
                ]}
              />
              <AnimatePresence mode="popLayout" initial={false}>
                {later || !win.asap ? (
                  <motion.div key="slots" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4">
                    <p className="mb-3 font-semibold text-muted">
                      {o.when.pick} · {o.when.today}
                    </p>
                    <TimeBoxes align="start" className="[--tb-surface:var(--bg)]" options={slotOptions} value={when === "asap" ? null : when} onChange={(time) => time && setWhen(time)} labels={d.time} label={o.when.pick} />
                  </motion.div>
                ) : (
                  <motion.p key="asap" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 flex items-center gap-2 text-lg">
                    <Icon name="clock" size={20} className="text-accent" />
                    <span>
                      {o.when.asap} — <b className="tnum">{fill(o.when.asapHint, { min: typicalLead })}</b>
                    </span>
                  </motion.p>
                )}
              </AnimatePresence>
            </>
          ) : (
            <p className="rounded-[var(--r-md)] bg-fg/6 px-4 py-3 font-semibold">{win.reason === "too_late" ? o.when.none : o.state.closed}</p>
          )}
        </div>
      </Block>
    </>
  );

  const whoStep = (
    <>
      <Block title={o.contact.title} first>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field">
            <span>{d.common.form.name}</span>
            <input className={`input ${show("name") ? BAD : ""}`} data-field="name" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} placeholder={o.contact.namePh} autoComplete="given-name" autoCapitalize="words" enterKeyHint="next" maxLength={60} aria-invalid={show("name") || undefined} />
            {show("name") && <small className="text-sm font-semibold text-bad">{o.contact.nameShort}</small>}
          </label>
          <label className="field">
            <span>{d.common.form.phone}</span>
            <input className={`input ${show("phone") ? BAD : ""}`} data-field="phone" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} type="tel" inputMode="tel" autoComplete="tel" placeholder="600 700 800" enterKeyHint="next" maxLength={24} aria-invalid={show("phone") || undefined} />
            {show("phone") ? <small className="text-sm font-semibold text-bad">{d.common.form.badPhone}</small> : <small className="text-sm text-muted">{o.contact.phoneHint}</small>}
          </label>
          <label className="field sm:col-span-2">
            <span>
              {d.common.form.email} · {d.common.form.optional}
            </span>
            <input className={`input ${show("email") ? BAD : ""}`} data-field="email" value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="ty@example.com" enterKeyHint="next" maxLength={120} aria-invalid={show("email") || undefined} />
            {show("email") ? <small className="text-sm font-semibold text-bad">{d.common.form.badEmail}</small> : <small className="text-sm text-muted">{o.contact.emailHint}</small>}
          </label>
        </div>
      </Block>
      <Block title={o.note.label}>
        <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={o.note.ph} maxLength={400} rows={2} aria-label={o.note.label} />
      </Block>
    </>
  );

  const payStep = (
    <>
      <Block title={o.pay.title} first>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label={o.pay.title} data-field="payment" tabIndex={-1}>
          {methods.map((m) => {
            const on = pay === m;
            const title = m === "cash" ? o.pay.cash : m === "card_on_delivery" ? o.pay.card : o.pay.online;
            const hint = m === "cash" ? (type === "delivery" ? o.pay.cashDelivery : o.pay.cashPickup) : m === "card_on_delivery" ? (type === "delivery" ? o.pay.cardDelivery : o.pay.cardPickup) : o.pay.onlineHint;
            return (
              <button key={m} type="button" role="radio" aria-checked={on} onClick={() => setPay(m)} className={`relative flex min-h-[4.25rem] items-center gap-3.5 rounded-[var(--r-md)] px-4 py-3 text-left transition-colors ${on ? "text-on-accent" : "bg-card shadow-[inset_0_0_0_1.5px_var(--line)]"}`}>
                {on && <motion.span layoutId="pay" className="absolute inset-0 rounded-[var(--r-md)] bg-accent" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                <span className={`relative grid size-11 shrink-0 place-items-center rounded-full ${on ? "bg-on-accent/15" : "bg-fg/7"}`}>
                  <Icon name={paymentIcon[m]} size={21} />
                </span>
                <span className="relative min-w-0 flex-1">
                  <span className="block text-[1.05rem] font-bold leading-tight">{title}</span>
                  <span className={`block text-sm ${on ? "opacity-85" : "text-muted"}`}>{hint}</span>
                  {m === "online" && online === "demo" && <span className={`mt-0.5 block text-sm font-semibold ${on ? "" : "text-accent"}`}>{o.pay.onlineDemo}</span>}
                </span>
                <span className={`relative grid size-6 shrink-0 place-items-center rounded-full ${on ? "bg-on-accent text-accent" : "shadow-[inset_0_0_0_1.5px_var(--line)]"}`}>{on && <Icon name="check" size={14} strokeWidth={3} />}</span>
              </button>
            );
          })}
        </div>
      </Block>

      {/* one more question before the bill, the way a till asks it (basket first: it was asked under the basket already) */}
      {!checkout && !paused && !empty && view.suggestions.length > 0 && (
        <Block title={o.suggest.title}>
          <Suggestions items={view.suggestions} compact title={false} />
        </Block>
      )}

      {/* the bill */}
      <Block
        title={o.summary.title}
        action={
          !empty && (
            <button type="button" onClick={editBasket} className="btn btn-soft btn-sm !min-h-11">
              <Icon name="edit" size={15} /> {o.summary.edit}
            </button>
          )
        }
      >
        {empty && quote.gone.length === 0 ? (
          <div className="flex items-center gap-4 rounded-[var(--r-md)] bg-fg/6 p-4">
            <div className="w-20 shrink-0">
              <Mark mood="shy" />
            </div>
            <div className="min-w-0">
              <p className="display t-4">{o.basket.emptyTitle}</p>
              <p className="text-muted">{o.basket.emptyText}</p>
            </div>
          </div>
        ) : (
          <>
            {(win.asap || win.slots.length > 0) && (
              <p className="mb-4 flex items-center gap-2.5 font-semibold" data-order-when>
                <Icon name={type === "delivery" ? "scooter" : "bag"} size={19} className="shrink-0 text-accent" />
                <span className="tnum min-w-0">{when === "asap" ? `${o.when.asap} — ${fill(o.when.asapHint, { min: typicalLead })}` : fill(slotLine, { time: when })}</span>
              </p>
            )}
            <ul className="mb-4">
              {view.lines.map((l) => (
                <li key={l.key} className="flex items-baseline gap-2.5 py-1">
                  <span className="tnum shrink-0 font-bold">{l.qty}×</span>
                  <span className="min-w-0 flex-1">
                    {l.name}
                    {l.label && <span className="text-muted"> · {l.label}</span>}
                    {l.detail && <span className="block text-muted">{l.detail}</span>}
                  </span>
                  <span className="tnum shrink-0 text-muted">{money(l.unitPrice * l.qty)}</span>
                </li>
              ))}
            </ul>
            {quote.gone.length > 0 && (
              <p className="mb-4 flex items-start gap-2 rounded-[var(--r-md)] bg-bad/12 px-3.5 py-2.5 text-sm font-semibold text-bad">
                <Icon name="alert" size={17} className="mt-0.5 shrink-0" /> {o.errors[quote.gone[0].reason]}
              </p>
            )}
            <Totals quote={quote} type={type} located={located} />
          </>
        )}
      </Block>

      {/* the driver's tip: quiet, right before the button that pays */}
      {type === "delivery" && !empty && !hardStop && (
        <div className="border-t border-line pt-6">
          <p className="text-lg font-bold leading-tight">{o.tip.title}</p>
          <p className="mt-0.5 text-muted">{o.tip.hint}</p>
          <div className="mt-3 grid grid-cols-4 gap-2" role="radiogroup" aria-label={o.tip.title}>
            {TIP_CHOICES.map((v) => {
              const on = tip === v;
              return (
                <button key={v} type="button" role="radio" aria-checked={on} onClick={() => setTip(v)} className={`tnum relative min-h-12 rounded-[var(--r-md)] px-1 font-semibold leading-tight transition-colors ${on ? "text-on-accent" : "bg-fg/7 hover:bg-fg/12"}`}>
                  {on && <motion.span layoutId="tip" className="absolute inset-0 rounded-[var(--r-md)] bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span className="relative">{v ? money(v) : o.tip.none}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <AnimatePresence initial={false}>
        {fail && !hardStop && (
          <motion.p key={fail} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-6 flex items-start gap-2.5 rounded-[var(--r-md)] bg-bad/12 px-4 py-3 font-semibold text-bad" role="alert">
            <Icon name="alert" size={19} className="mt-0.5 shrink-0" /> {o.errors[fail]}
          </motion.p>
        )}
      </AnimatePresence>
      {hardStop && <div className="mt-6">{stopCard}</div>}
      {!hardStop && !(empty && quote.gone.length === 0) && <p className="mt-5 text-center text-sm text-muted">{consent}</p>}
    </>
  );

  /* ── the blocks of the page; the two orders put them in different places ── */
  const status = (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-2" role="status">
        {paused ? (
          <span className="chip chip-accent !whitespace-normal">{o.state.paused}</span>
        ) : win.asap ? (
          <>
            {/* "open until" stands in the header of every page: here only what ordering adds to it */}
            <span className="chip">
              <Icon name="clock" size={14} /> {fill(type === "delivery" ? o.state.etaDelivery : o.state.etaPickup, { min: typicalLead })}
            </span>
            {type === "delivery" && <span className="chip">{fill(d.common.open.lastOrder, { time: settings.delivery.lastOrderTime })}</span>}
          </>
        ) : win.slots.length ? (
          <span className="chip chip-accent !whitespace-normal">{win.open ? fill(o.state.open, { time: win.closes ?? "" }) : fill(o.state.preorder, { time: win.nextOpen?.time ?? "" })}</span>
        ) : (
          <>
            <span className="chip chip-accent !whitespace-normal">{win.reason === "too_late" ? o.state.tooLate : o.state.closed}</span>
            {win.nextOpen && <span className="chip !whitespace-normal">{fill(o.state.closedNext, { when: fill(d.common.open.opensAt, { day: dayWord(win.nextOpen.date), time: win.nextOpen.time }) })}</span>}
          </>
        )}
        {!paused && settings.delivery.delayMin > 0 && (win.asap || win.slots.length > 0) && (
          <span className="chip chip-accent !whitespace-normal">
            <Icon name="fire" size={14} /> {fill(o.state.delay, { min: settings.delivery.delayMin })}
          </span>
        )}
      </div>
      {!settings.delivery.enabled && settings.pickup.enabled && <p className="mt-3 font-semibold">{o.state.deliveryOff}</p>}
      {!settings.pickup.enabled && settings.delivery.enabled && <p className="mt-3 font-semibold">{o.state.pickupOff}</p>}

      {paused && (
        <div data-theme="cream" className="mt-6 flex flex-col gap-4 rounded-[var(--r-lg)] bg-bg p-5 text-fg sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="w-20 shrink-0">
              <Mark mood="sleep" />
            </div>
            <p className="lead">{t(settings.delivery.pauseNote) || o.state.pausedText}</p>
          </div>
          {call}
        </div>
      )}
    </>
  );

  /** the till: three steps, one on screen at a time */
  const tillBlock = (className: string) => (
    <div id="kasa" ref={till} data-theme="cream" className={`-mx-[var(--pad)] scroll-mt-[var(--header-h)] overflow-clip bg-bg px-[var(--pad)] pt-8 text-fg lg:rounded-[var(--r-xl)] lg:px-10 lg:pt-10 ${className}`}>
      <StepRail labels={stepLabels} current={step} reached={reached} onPick={(i) => goTo(i)} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}>
          {step === 0 ? whereStep : step === 1 ? whoStep : payStep}
        </motion.div>
      </AnimatePresence>
      <StepBar back={step > 0 ? () => goTo(step - 1) : undefined}>
        {step < LAST ? (
          <button type="button" onClick={next} className="btn btn-lg btn-block">
            {o.checkout.next} <Icon name="arrow" size={20} />
          </button>
        ) : hardStop ? (
          <a href={telHref(settings.contact.phone)} className="btn btn-lg btn-ink btn-block">
            <Icon name="phone" size={20} /> {fill(o.state.call, { phone: prettyPhone(settings.contact.phone) })}
          </a>
        ) : empty && quote.gone.length === 0 ? (
          <button type="button" onClick={toMenu} className="btn btn-lg btn-block">
            {d.common.cta.menu}
          </button>
        ) : (
          <button type="button" onClick={submit} disabled={sending} className="btn btn-lg btn-block !text-[1.15rem]">
            {sending ? (
              <>
                <Dots /> <span className="sr-only">{o.cta.sending}</span>
              </>
            ) : (
              payLabel
            )}
          </button>
        )}
      </StepBar>
    </div>
  );

  const menuBlock = (title: string) => (
    <div id="menu" className="min-w-0 scroll-mt-[var(--header-h)]">
      <h2 className="display t-2 pb-4 pt-10">{title}</h2>
      <MenuList groups={groups} locked={paused} />
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      {checkout ? (
        <>
          {/* ───────────── basket first: the order, the till, then the whole menu ───────────── */}
          <section data-theme="wine" className="section page-top !pb-10 lg:!pb-14">
            <div className="wrap">
              <h1 className="display t-1">
                <span className="block">{o.checkout.head.a}</span>
                <span className="block text-accent">{o.checkout.head.b}</span>
              </h1>
              {status}
            </div>
          </section>

          <section data-theme="paper" className="section !py-0">
            <div className="wrap">
              <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-x-12 xl:gap-x-16">
                {/* a phone: right under the headline; a wide screen: the column on the right, riding along the till and the menu */}
                <div id="koszyk" className="scroll-mt-[calc(var(--header-h)+1rem)] pt-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-0">
                  <div ref={basketCard} className="card p-5 sm:p-6 lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:my-10 lg:flex lg:max-h-[calc(100dvh-var(--header-h)-3rem)] lg:flex-col">
                    <h2 className="display t-3 max-lg:sr-only">{o.basket.title}</h2>
                    <div className="lg:no-scrollbar lg:-mx-1 lg:mt-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-1" data-lenis-prevent>
                      <BasketContent column />
                    </div>
                  </div>
                </div>
                <div className="min-w-0 lg:col-start-1 lg:row-start-1">{tillBlock("mt-10 lg:mx-0 lg:mt-10")}</div>
                <div className="min-w-0 pb-6 lg:col-start-1 lg:row-start-2 lg:pb-16">{menuBlock(o.checkout.more)}</div>
              </div>
            </div>
          </section>
        </>
      ) : (
        <>
          {/* ───────────── menu first: what, where to ───────────── */}
          <section data-theme="wine" className="section page-top !pb-10 lg:!pb-14">
            <div className="wrap">
              <h1 className="display t-1">
                <span className="block">{type === "delivery" ? o.hero.deliveryA : o.hero.pickupA}</span>
                <span className="block overflow-hidden pb-[0.12em]">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span key={type} className="block text-accent" initial={{ y: "70%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-70%", opacity: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
                      {type === "delivery" ? o.hero.deliveryB : o.hero.pickupB}
                    </motion.span>
                  </AnimatePresence>
                </span>
              </h1>
              <p className="lead mt-4 max-w-xl opacity-90">{type === "delivery" ? o.hero.lead : o.hero.leadPickup}</p>

              {/* on a phone the two answers share the full width; a long one may take two lines, nothing is cut off */}
              {typeSwitch("mt-7")}
              {status}
            </div>
          </section>

          {/* ───────────── the menu (+ the basket column on wide screens), then the till ───────────── */}
          <section data-theme="paper" className="section !py-0">
            <div className="wrap">
              <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-12 xl:gap-16">
                {menuBlock(o.menu.title)}

                {/* wide screens: the basket rides along on the right while the menu scrolls */}
                <aside className="hidden lg:block" aria-label={o.basket.title}>
                  <div className="sticky top-[calc(var(--header-h)+1.5rem)] my-10">
                    <div className="card flex max-h-[calc(100dvh-var(--header-h)-3rem)] flex-col p-6">
                      <h2 className="display t-3">{o.basket.title}</h2>
                      <div className="no-scrollbar -mx-1 mt-2 min-h-0 flex-1 overflow-y-auto px-1" data-lenis-prevent>
                        <BasketContent column />
                      </div>
                      {!empty && !tillSeen && (
                        <button type="button" onClick={toCheckout} className="btn btn-block mt-5">
                          {o.basket.toCheckout} <Icon name="arrow" size={18} />
                        </button>
                      )}
                    </div>
                  </div>
                </aside>
              </div>
              {tillBlock("mt-14 lg:mx-auto lg:mb-16 lg:max-w-3xl")}
            </div>
          </section>
        </>
      )}

      {/* phones: the basket button that unfolds into the order and its pay button */}
      <BasketDock
        shown={cart.ready && cart.count > 0 && !tillSeen && !basket.open}
        open={panel}
        onOpen={() => setPanel(true)}
        onClose={closePanel}
        count={cart.count}
        view={view}
        quote={quote}
        type={type}
        located={located}
        payLabel={payLabel}
        onPay={submit}
        sending={sending}
        notice={fail ? o.errors[fail] : null}
        stop={stopCard}
        footnote={consent}
      />

      <DemoPaySheet open={demoPay} onClose={() => setDemoPay(false)} amount={amount} busy={sending} onPay={() => void send()} />
    </MotionConfig>
  );
}

function TypeLabel({ icon, text }: { icon: "scooter" | "bag"; text: string }) {
  return (
    <>
      <Icon name={icon} size={18} className="shrink-0" />
      <span className="whitespace-normal text-balance text-left leading-tight">{text}</span>
    </>
  );
}

/** One question of a step; the first one's title is the step's headline. */
function Block({ title, first = false, action, children }: { title: string; first?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={first ? "pb-7 pt-6" : "border-t border-line py-7"}>
      <div className="flex items-center justify-between gap-3">
        <h3 className={`display ${first ? "t-2" : "t-3"}`}>{title}</h3>
        {action}
      </div>
      <div className={first ? "mt-5" : "mt-4"}>{children}</div>
    </section>
  );
}

/** "… akceptujesz {terms} i {privacy}." with real links in place of the markers */
function Rich({ text, parts }: { text: string; parts: Record<string, ReactNode> }) {
  return (
    <>
      {text.split(/(\{\w+\})/).map((chunk, i) => {
        const key = /^\{(\w+)\}$/.exec(chunk)?.[1];
        return <Fragment key={i}>{key && parts[key] ? parts[key] : chunk}</Fragment>;
      })}
    </>
  );
}
