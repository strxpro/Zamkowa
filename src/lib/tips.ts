import "server-only";
/**
 * Tip cards (/t/<code>): who a tip is for, how it is split, how it is paid and how the owner settles
 * with her people.
 *
 * Money flow, honestly: a tip lands on the RESTAURANT's payment account (Stripe) — or nowhere at all
 * in demo mode. The app keeps a ledger: every paid tip is cut into shares (whole grosze, the sum is
 * exact), "Wypłacono" in the panel records a Payout for one person and covers that person's open
 * shares. Instant automatic payouts to each employee would need every employee onboarded with the
 * payment provider (Stripe Connect); this module does not pretend to do that.
 *
 * Ledger rule: a person's share of a tip is settled when a Payout of that person lists the tip id.
 * `tip.payoutId` is stamped once EVERY share of the tip has been paid out (for a one-person tip that
 * is simply the payout that covered it).
 */
import crypto from "node:crypto";
import { db, kv } from "./db";
import { tipPaid } from "./hooks";
import type { Locale } from "./i18n";
import { cleanText, underLimit } from "./reviews";
import { abs } from "./site";
import type { Payout, Staff, Tip, TipCard } from "./types";
import { clamp, uid } from "./util";

/** grosze: 2 zł – 500 zł */
export const TIP_MIN = 200;
export const TIP_MAX = 50_000;
export const TIP_MESSAGE_MAX = 240;

/** Real payments are on when the Stripe secret key is set; otherwise the tip page runs as a labelled demo. */
export const stripeEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);

/* ───────────────────────────── who gets what ───────────────────────────── */

export type Recipient = { staff: Staff; weight: number };

/**
 * The people a card pays, with their weights. Only active staff count:
 * person → that one person · split → the chosen people with their weights · pool → everyone active, equal.
 * An empty list means the card cannot take tips right now.
 */
export function cardRecipients(card: TipCard, staff: Staff[]): Recipient[] {
  const active = staff.filter((s) => s.active);
  if (card.mode === "pool") return active.map((s) => ({ staff: s, weight: 1 }));
  const picked = card.staffIds.map((id) => active.find((s) => s.id === id)).filter((s): s is Staff => Boolean(s));
  if (card.mode === "person") return picked.slice(0, 1).map((s) => ({ staff: s, weight: 1 }));
  return picked.map((s) => ({ staff: s, weight: card.weights ? Math.max(0, Number(card.weights[s.id]) || 0) : 1 })).filter((r) => r.weight > 0);
}

/**
 * Cut `total` (a whole number) into whole parts proportional to `weights`. Every part is rounded
 * down and what is left over goes to the largest part, so the parts always add up to `total`.
 */
export function splitExact(total: number, weights: number[]): number[] {
  // weights as integers (three decimals are plenty) keep the arithmetic exact
  const w = weights.map((x) => Math.max(0, Math.round(x * 1000)));
  const sum = w.reduce((a, b) => a + b, 0);
  if (!w.length || sum <= 0 || total <= 0) return w.map(() => 0);
  const parts = w.map((x) => Math.floor((total * x) / sum));
  const rest = total - parts.reduce((a, b) => a + b, 0);
  let top = 0;
  for (let i = 1; i < parts.length; i++) if (parts[i] > parts[top]) top = i;
  parts[top] += rest;
  return parts;
}

/** Shares of `amount` grosze for a card, computed the moment the tip is paid. */
export function computeShares(amount: number, card: TipCard, staff: Staff[]): Tip["shares"] {
  const who = cardRecipients(card, staff);
  const parts = splitExact(amount, who.map((r) => r.weight));
  return who.map((r, i) => ({ staffId: r.staff.id, amount: parts[i] })).filter((s) => s.amount > 0);
}

/** Recipients with whole percentages that add up to 100 (same rounding rule as the money). */
export function recipientPercents(card: TipCard, staff: Staff[]): (Recipient & { percent: number })[] {
  const who = cardRecipients(card, staff);
  const pct = splitExact(100, who.map((r) => r.weight));
  return who.map((r, i) => ({ ...r, percent: pct[i] }));
}

/* ───────────────────────────── cards ───────────────────────────── */

export const normCode = (raw: string) => raw.trim().toLowerCase();
/** 2–24 characters: letters, digits and dashes; this is the last part of the printed link */
export const validCode = (code: string) => /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])$/.test(code);

export async function cardByCode(code: string): Promise<TipCard | undefined> {
  const c = normCode(code);
  if (!c) return undefined;
  return db.find("tipCards", (x) => normCode(x.code) === c);
}

/** A short random code nobody uses yet, without look-alike characters: "k7m3xq". */
export async function freshCode(): Promise<string> {
  const taken = new Set((await db.list("tipCards")).map((c) => normCode(c.code)));
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  for (;;) {
    const code = Array.from(crypto.randomBytes(6), (b) => abc[b % abc.length]).join("");
    if (!taken.has(code)) return code;
  }
}

/** One more scan of a card (the caller makes sure a visit is counted once). */
export async function countScan(cardId: string): Promise<void> {
  await db.update("tipCards", cardId, (doc) => {
    doc.scans = (doc.scans ?? 0) + 1;
  });
}

/* ───────────────────────────── paying a tip ───────────────────────────── */

export type TipInput = { code: unknown; amount: unknown; rating?: unknown; message?: unknown; locale: Locale; /** demo mode only: which fake method the guest picked */ simulate?: unknown };
export type TipError = "card" | "amount" | "limit" | "provider" | "demo";
export type TipStart = { tipId: string; paid: true } | { tipId: string; url: string } | { error: TipError };

/**
 * A guest pressed "Zostaw 10 zł". With Stripe: stores the tip as pending and returns the Checkout
 * URL. Without it (demo): the simulated sheet already "paid", so the tip is settled at once with
 * payment.method "demo" and marked as a sample row.
 */
export async function startTip(input: TipInput, visitor: string): Promise<TipStart> {
  const card = await cardByCode(String(input.code ?? ""));
  if (!card || !card.active) return { error: "card" };
  const staff = await db.list("staff");
  if (!cardRecipients(card, staff).length) return { error: "card" };
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount < TIP_MIN || amount > TIP_MAX) return { error: "amount" };
  const live = stripeEnabled();
  const simulate = input.simulate === "blik" || input.simulate === "card" ? input.simulate : null;
  if (!live && !simulate) return { error: "demo" };
  if (!(await underLimit(`rl:tip:${new Date().toISOString().slice(0, 13)}:${visitor}`, 20))) return { error: "limit" };

  const rating = Number(input.rating);
  const message = cleanText(input.message, TIP_MESSAGE_MAX);
  const tip: Tip = {
    id: uid(),
    cardId: card.id,
    amount,
    fee: 0,
    shares: [],
    ...(message ? { message } : {}),
    ...(Number.isInteger(rating) && rating >= 1 && rating <= 5 ? { rating } : {}),
    payment: { method: live ? "card" : "demo", status: "pending", provider: live ? "stripe" : "demo" },
    ...(live ? {} : { demo: true }),
    createdAt: new Date().toISOString(),
  };
  await db.save("tips", tip);

  if (!live) {
    await settleTip(tip.id, { method: "demo", provider: "demo", ref: simulate ?? undefined });
    return { tipId: tip.id, paid: true };
  }
  try {
    const session = await createCheckout(tip, input.locale, { page: abs(`/t/${encodeURIComponent(card.code)}`), paidKey: "paid", cancelKey: "cancelled", ref: card.code, label: card.label });
    await db.update("tips", tip.id, (doc) => {
      doc.payment.ref = session.id;
    });
    return { tipId: tip.id, url: session.url };
  } catch (e) {
    console.error("[tips] checkout", e);
    await failTip(tip.id);
    return { error: "provider" };
  }
}

/* ───────────────────────────── a tip for the driver ───────────────────────────── */

/** `cardId` of a tip left on the tracking page: it belongs to an order, not to a tip card */
export const ORDER_TIP_CARD = "order";

/** The driver gets the whole tip (their id stands in the share); without a driver it is the team's, equal parts. */
function orderShares(amount: number, driverId: string | undefined, staff: Staff[]): Tip["shares"] {
  if (amount <= 0) return [];
  if (driverId) return [{ staffId: driverId, amount }];
  const team = staff.filter((s) => s.active);
  const parts = splitExact(amount, team.map(() => 1));
  return team.map((s, i) => ({ staffId: s.id, amount: parts[i] })).filter((x) => x.amount > 0);
}

export type OrderTipInput = { token: unknown; amount: unknown; locale: Locale; /** demo mode only, as in startTip */ simulate?: unknown };

/**
 * "Napiwek dla kierowcy" on the tracking page, once the order has arrived. The tracking token is the
 * proof; the tip is tied to the order and to the driver who brought it (a pickup's tip goes to the
 * team). Same amounts, limits and payment as startTip; Stripe sends the guest back to /track/<token>
 * with `tip=<id>` (paid) or `tipCancelled=<id>`.
 */
export async function startOrderTip(input: OrderTipInput, visitor: string): Promise<TipStart> {
  const token = String(input.token ?? "");
  const order = token.length >= 12 ? await db.find("orders", (o) => o.token === token) : undefined;
  if (!order || (order.status !== "delivered" && order.status !== "picked_up")) return { error: "card" };
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount < TIP_MIN || amount > TIP_MAX) return { error: "amount" };
  const live = stripeEnabled();
  const simulate = input.simulate === "blik" || input.simulate === "card" ? input.simulate : null;
  if (!live && !simulate) return { error: "demo" };
  if (!(await underLimit(`rl:tip:${new Date().toISOString().slice(0, 13)}:${visitor}`, 20))) return { error: "limit" };

  const driverId = order.type === "delivery" ? order.driverId : undefined;
  const tip: Tip = {
    id: uid(),
    cardId: ORDER_TIP_CARD,
    orderId: order.id,
    ...(driverId ? { driverId } : {}),
    amount,
    fee: 0,
    shares: [],
    payment: { method: live ? "card" : "demo", status: "pending", provider: live ? "stripe" : "demo" },
    // a simulated payment, or a tip on a sample order, is a sample too
    ...(!live || order.demo ? { demo: true } : {}),
    createdAt: new Date().toISOString(),
  };
  await db.save("tips", tip);

  if (!live) {
    await settleTip(tip.id, { method: "demo", provider: "demo", ref: simulate ?? undefined });
    return { tipId: tip.id, paid: true };
  }
  try {
    const driver = driverId ? await db.get("drivers", driverId) : undefined;
    const session = await createCheckout(tip, input.locale, { page: abs(`/track/${encodeURIComponent(token)}`), paidKey: "tip", cancelKey: "tipCancelled", ref: `order:${order.code}`, label: `${driver ? `kierowca ${driver.name}` : "zespół"} · ${order.code}` });
    await db.update("tips", tip.id, (doc) => {
      doc.payment.ref = session.id;
    });
    return { tipId: tip.id, url: session.url };
  } catch (e) {
    console.error("[tips] order checkout", e);
    await failTip(tip.id);
    return { error: "provider" };
  }
}

/**
 * Mark a tip as paid — exactly once. The shares are computed here, from what is left after the
 * provider's fee, with the card and the team as they are at this moment. Tells the owner (hooks).
 */
export async function settleTip(id: string, pay: { method: Tip["payment"]["method"]; provider: string; ref?: string; fee?: number }): Promise<Tip | undefined> {
  const before = await db.get("tips", id);
  if (!before) return undefined;
  if (before.payment.status === "paid") return before;
  const [card, staff] = await Promise.all([before.orderId ? undefined : db.get("tipCards", before.cardId), db.list("staff")]);
  const fee = clamp(Math.round(pay.fee ?? 0), 0, before.amount);
  const shares = before.orderId ? orderShares(before.amount - fee, before.driverId, staff) : card ? computeShares(before.amount - fee, card, staff) : [];
  let fresh = false;
  const tip = await db.update("tips", id, (doc) => {
    if (doc.payment.status === "paid") return;
    doc.fee = fee;
    doc.shares = shares;
    doc.payment = { method: pay.method, status: "paid", provider: pay.provider, ...(pay.ref ? { ref: pay.ref } : {}) };
    fresh = true;
  });
  // the return page and the webhook may both get here: one notification only
  if (tip && fresh && (await kv.once(`tip:paid:${id}`))) await tipPaid(tip);
  return tip;
}

/** The guest left the payment page or the session expired: nothing was charged. */
export async function failTip(id: string): Promise<void> {
  await db.update("tips", id, (doc) => {
    if (doc.payment.status === "pending") doc.payment.status = "failed";
  });
}

/* ───────────────────────────── Stripe (plain fetch, no SDK) ───────────────────────────── */

type StripeSession = {
  id: string;
  url: string;
  status: "open" | "complete" | "expired" | null;
  payment_status: "paid" | "unpaid" | "no_payment_required";
  client_reference_id: string | null;
  amount_total: number | null;
  currency: string | null;
  payment_intent:
    | null
    | string
    | {
        id: string;
        latest_charge: null | string | { payment_method_details?: { type?: string } | null; balance_transaction?: null | string | { fee: number; currency: string } };
      };
};

async function stripe<T>(path: string, form?: [string, string][]): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: form ? "POST" : "GET",
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: form ? new URLSearchParams(form).toString() : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`stripe ${res.status}: ${json.error?.message ?? "request failed"}`);
  return json;
}

const productName: Record<Locale, string> = { pl: "Napiwek — Zamkowa", en: "Tip — Zamkowa", it: "Mancia — Zamkowa" };

/** Where Checkout sends the guest back: the page, the query keys that carry the tip id, and what it was for. */
type Back = { page: string; paidKey: string; cancelKey: string; ref: string; label: string };

/** Stripe Checkout for one tip: card + BLIK, PLN, back to the page it was left on when done. */
async function createCheckout(tip: Tip, locale: Locale, back: Back): Promise<StripeSession> {
  const page = back.page;
  return stripe<StripeSession>("/checkout/sessions", [
    ["mode", "payment"],
    ["payment_method_types[]", "card"],
    ["payment_method_types[]", "blik"],
    ["line_items[0][quantity]", "1"],
    ["line_items[0][price_data][currency]", "pln"],
    ["line_items[0][price_data][unit_amount]", String(tip.amount)],
    ["line_items[0][price_data][product_data][name]", productName[locale]],
    ["client_reference_id", tip.id],
    ["metadata[tipId]", tip.id],
    ["metadata[card]", back.ref],
    ["payment_intent_data[description]", `Napiwek · ${back.label}`.slice(0, 200)],
    ["payment_intent_data[metadata][tipId]", tip.id],
    ["locale", locale],
    // {CHECKOUT_SESSION_ID} is filled in by Stripe; it must reach Stripe with its braces intact
    ["success_url", `${page}?lang=${locale}&${back.paidKey}=${tip.id}&session_id={CHECKOUT_SESSION_ID}`],
    ["cancel_url", `${page}?lang=${locale}&${back.cancelKey}=${tip.id}`],
  ]);
}

/**
 * Ask Stripe what really happened to a Checkout session and settle the tip if it was paid.
 * Called from the return page and from the webhook; never trusts anything the browser sent except
 * the two ids, and those must match what Stripe says.
 */
export async function confirmCheckout(tipId: string, sessionId: string): Promise<"paid" | "pending" | "failed" | "unknown"> {
  const tip = await db.get("tips", tipId);
  if (!tip) return "unknown";
  if (tip.payment.status === "paid") return "paid";
  if (!stripeEnabled() || !/^cs_[A-Za-z0-9_]{8,}$/.test(sessionId)) return "unknown";
  if (tip.payment.ref && tip.payment.ref !== sessionId) return "unknown";
  let session: StripeSession;
  try {
    session = await stripe<StripeSession>(`/checkout/sessions/${sessionId}?expand[]=payment_intent.latest_charge.balance_transaction`);
  } catch (e) {
    console.error("[tips] confirm", e);
    return "pending";
  }
  if (session.client_reference_id !== tip.id || session.amount_total !== tip.amount || session.currency !== "pln") return "unknown";
  if (session.payment_status === "paid") {
    const intent = typeof session.payment_intent === "object" ? session.payment_intent : null;
    const charge = intent && typeof intent.latest_charge === "object" ? intent.latest_charge : null;
    const balance = charge && typeof charge.balance_transaction === "object" ? charge.balance_transaction : null;
    await settleTip(tip.id, {
      method: charge?.payment_method_details?.type === "blik" ? "blik" : "card",
      provider: "stripe",
      ref: intent?.id ?? session.id,
      // the fee is known once Stripe has booked the charge; only a PLN fee can be taken out of a PLN tip
      fee: balance && balance.currency === "pln" ? balance.fee : 0,
    });
    return "paid";
  }
  if (session.status === "expired") {
    await failTip(tip.id);
    return "failed";
  }
  return "pending";
}

/** Stripe's webhook signature ("t=…,v1=…" over `${t}.${rawBody}`), checked when STRIPE_WEBHOOK_SECRET is set. */
export function stripeSignatureOk(rawBody: string, header: string | null): boolean {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return true;
  if (!header) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sent = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!t || !sent.length || Math.abs(Date.now() / 1000 - Number(t)) > 600) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  return sent.some((v) => v.length === expected.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(expected)));
}

/* ───────────────────────────── ledger & payouts ───────────────────────────── */

const shareKey = (staffId: string, tipId: string) => `${staffId}:${tipId}`;
const settledKeys = (payouts: Payout[]) => new Set(payouts.flatMap((p) => p.tipIds.map((t) => shareKey(p.staffId, t))));

export type OpenBalance = { owed: number; tipIds: string[]; /** part of `owed` that comes from simulated (demo) tips */ demo: number; lastAt?: string };

/** What each person is still owed: the sum of their shares in paid tips no payout has covered yet. */
export function openBalances(tips: Tip[], payouts: Payout[]): Map<string, OpenBalance> {
  const settled = settledKeys(payouts);
  const out = new Map<string, OpenBalance>();
  for (const tip of tips) {
    if (tip.payment.status !== "paid") continue;
    for (const share of tip.shares) {
      if (share.amount <= 0 || settled.has(shareKey(share.staffId, tip.id))) continue;
      const b = out.get(share.staffId) ?? { owed: 0, tipIds: [], demo: 0 };
      b.owed += share.amount;
      b.tipIds.push(tip.id);
      if (tip.demo) b.demo += share.amount;
      if (!b.lastAt || tip.createdAt > b.lastAt) b.lastAt = tip.createdAt;
      out.set(share.staffId, b);
    }
  }
  return out;
}

let paying: Promise<unknown> = Promise.resolve();

/**
 * "Wypłacono": the owner has handed over (BLIK / transfer / cash) everything this person was owed.
 * Records the payout and covers the person's open shares; one at a time, so a double tap cannot pay twice.
 */
export function recordPayout(staffId: string, method: Payout["method"], note?: string): Promise<Payout | { error: string }> {
  const run = paying.then(async (): Promise<Payout | { error: string }> => {
    const [tips, payouts, person] = await Promise.all([db.list("tips"), db.list("payouts"), db.get("staff", staffId)]);
    if (!person) return { error: "Nie ma takiej osoby." };
    const open = openBalances(tips, payouts).get(staffId);
    if (!open || open.owed <= 0) return { error: "Nie ma nic do wypłaty." };
    const cleanNote = cleanText(note, 200, true);
    const payout: Payout = { id: uid(), staffId, amount: open.owed, tipIds: open.tipIds, method, ...(cleanNote ? { note: cleanNote } : {}), at: new Date().toISOString() };
    await db.save("payouts", payout);
    // stamp the tips that are now paid out in full
    const settled = settledKeys([...payouts, payout]);
    const covered = new Set(open.tipIds);
    const done = tips.filter((t) => covered.has(t.id) && !t.payoutId && t.shares.every((s) => settled.has(shareKey(s.staffId, t.id))));
    await db.saveMany("tips", done.map((t) => ({ ...t, payoutId: payout.id })));
    return payout;
  });
  paying = run.catch(() => {});
  return run;
}

/** Totals per card for the panel: what paid tips brought in and how many there were. */
export function cardTotals(tips: Tip[]): Map<string, { collected: number; count: number }> {
  const out = new Map<string, { collected: number; count: number }>();
  for (const t of tips) {
    if (t.payment.status !== "paid") continue;
    const c = out.get(t.cardId) ?? { collected: 0, count: 0 };
    c.collected += t.amount;
    c.count += 1;
    out.set(t.cardId, c);
  }
  return out;
}
