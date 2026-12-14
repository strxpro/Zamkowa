import "server-only";
/**
 * Orders: placing one (quoteOrder / createOrder), its lifecycle, what the guest's tracking page may
 * see, and what the driver's phone does. EVERY status change — panel, Telegram button, voice
 * command, driver's phone, POS — goes through setOrderStatus(), so the guest's e-mail, the
 * tracking page and the screens always hear about it (lib/hooks.ts).
 */
import { z } from "zod";
import { AVG_KMH, metresLeft, minutesFor, pointAlong, routeLength, type LatLng } from "@/components/map/geometry";
import { computeQuote, emailOk, orderSettings, phoneOk, TIP_MAX, zoneFor, type OrderErrorCode, type Quote, type QuoteIn } from "@/components/order/pricing";
import { db, kv } from "./db";
import { routeBetween } from "./geo";
import { orderChanged, orderCreated } from "./hooks";
import { locales } from "./i18n";
import { abs } from "./site";
import type { Driver, Order, OrderStatus, PaymentMethod, Settings } from "./types";
import { haversine, local, prettyPhone, secret, shortCode, uid } from "./util";

/** What may follow what. Finished orders (delivered, picked_up, cancelled) stay finished. */
export const orderFlow: Record<OrderStatus, OrderStatus[]> = {
  new: ["accepted", "cancelled"],
  accepted: ["preparing", "ready", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["on_the_way", "picked_up", "delivered", "cancelled"],
  on_the_way: ["delivered", "cancelled"],
  delivered: [],
  picked_up: [],
  cancelled: [],
};

export const isOpenOrder = (o: Pick<Order, "status">) => !["delivered", "picked_up", "cancelled"].includes(o.status);

export const orderStatusLabel: Record<OrderStatus, string> = {
  new: "Nowe",
  accepted: "Przyjęte",
  preparing: "W kuchni",
  ready: "Gotowe",
  on_the_way: "W drodze",
  delivered: "Dostarczone",
  picked_up: "Odebrane",
  cancelled: "Anulowane",
};

export type StatusOpts = {
  /** who did it: "panel", "telegram", "driver:<id>", "pos" */
  by?: string;
  /** minutes from now until delivery / pickup (set when accepting; moves the promise later on) */
  etaMin?: number;
  driverId?: string;
  /** skip the orderFlow check (the owner fixing a mistake) */
  force?: boolean;
};

/** Minutes the guest is promised when the kitchen accepts without naming a time. */
export async function defaultEtaMin(order: Order): Promise<number> {
  const s = await db.settings();
  if (order.type === "pickup") return s.pickup.prepMin + s.delivery.delayMin;
  const a = order.address;
  const byPlace = a && typeof a.lat === "number" && typeof a.lng === "number" ? zoneFor(s.delivery.zones, haversine(s.contact, { lat: a.lat, lng: a.lng })) : undefined;
  const zone = byPlace ?? s.delivery.zones.find((z) => order.deliveryFee === z.fee) ?? s.delivery.zones[0];
  return s.delivery.prepMin + s.delivery.delayMin + (zone?.etaMin ?? 15);
}

export async function setOrderStatus(id: string, status: OrderStatus, opts: StatusOpts = {}): Promise<Order | { error: string }> {
  const current = await db.get("orders", id);
  if (!current) return { error: "Nie ma takiego zamówienia." };
  const prev = current.status;
  if (prev === status && opts.etaMin === undefined && !opts.driverId) return current;
  if (prev !== status && !opts.force && !orderFlow[prev].includes(status)) return { error: `Zamówienie ${current.code} ma status „${orderStatusLabel[prev]}” — nie da się go zmienić na „${orderStatusLabel[status]}”.` };

  const eta = opts.etaMin ?? (status === "accepted" && !current.promisedAt ? await defaultEtaMin(current) : undefined);
  const now = new Date().toISOString();
  const order = await db.update("orders", id, (o) => {
    if (o.status !== status) {
      o.status = status;
      o.history.push({ status, at: now, by: opts.by });
    }
    if (eta !== undefined) o.promisedAt = new Date(Date.now() + eta * 60000).toISOString();
    if (opts.driverId) o.driverId = opts.driverId;
    if (status === "on_the_way") o.delivery = { ...o.delivery, startedAt: o.delivery?.startedAt ?? now };
    if (status === "delivered" || status === "picked_up") {
      o.delivery = { ...o.delivery, deliveredAt: now };
      if (o.payment.method !== "online" && o.payment.status === "unpaid") o.payment.status = "paid";
    }
    o.updatedAt = now;
  });
  if (!order) return { error: "Nie ma takiego zamówienia." };
  await orderChanged(order, prev, opts.by);
  return order;
}

export async function assignDriver(id: string, driverId: string | undefined): Promise<Order | undefined> {
  return db.update("orders", id, (o) => {
    o.driverId = driverId;
    o.updatedAt = new Date().toISOString();
  });
}

/* ───────────────────────────── placing an order ───────────────────────────── */

/** `halfId`: a half-and-half pizza, the pizza on the other half; `choice` / `extras`: what was picked on it (priced and checked by computeQuote) */
const lineSchema = z.object({ itemId: z.string().min(1).max(80), variantId: z.string().max(40).optional(), halfId: z.string().max(80).optional(), choice: z.string().max(60).optional(), extras: z.array(z.string().min(1).max(140)).max(12).optional(), qty: z.number().int().min(1).max(30), note: z.string().max(140).optional() });

export const quoteSchema = z.object({
  type: z.enum(["delivery", "pickup"]),
  lines: z.array(lineSchema).max(40),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  tip: z.number().int().min(0).max(TIP_MAX).multipleOf(100).optional(),
  when: z.string().regex(/^(asap|\d{2}:\d{2})$/).optional(),
});

export const orderSchema = z.object({
  type: z.enum(["delivery", "pickup"]),
  lines: z.array(lineSchema).min(1).max(40),
  address: z
    .object({
      street: z.string().trim().min(2).max(120),
      city: z.string().trim().min(2).max(60),
      postal: z.string().trim().max(12).optional(),
      note: z.string().trim().max(200).optional(),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  when: z.string().regex(/^(asap|\d{2}:\d{2})$/),
  customer: z.object({
    name: z.string().trim().min(2).max(60),
    phone: z.string().trim().max(24).refine(phoneOk),
    email: z.string().trim().max(120).optional(),
  }),
  payment: z.enum(["cash", "card_on_delivery", "online"]),
  tip: z.number().int().min(0).max(TIP_MAX).multipleOf(100).optional(),
  note: z.string().trim().max(400).optional(),
  locale: z.enum(locales),
});
export type OrderInput = z.infer<typeof orderSchema>;

/** The slot is checked a little generously: it was on the list when the guest opened the page. */
const GRACE_MIN = 20;

/** Authoritative prices, fees, zone and time window for a basket — nothing is saved. */
export async function quoteOrder(input: QuoteIn, graceMin = 0): Promise<{ quote: Quote; settings: Settings }> {
  const [settings, items] = await Promise.all([db.settings(), db.list("items")]);
  return { quote: computeQuote(input, orderSettings(settings), items, Date.now(), graceMin), settings };
}

type Failed = { error: string; code: OrderErrorCode };
const failText: Record<OrderErrorCode, string> = {
  paused: "Zamówienia online są chwilowo wstrzymane.",
  delivery_off: "Dostawa jest teraz wyłączona.",
  pickup_off: "Odbiór osobisty jest teraz wyłączony.",
  closed: "Restauracja jest teraz zamknięta.",
  too_late: "Na dziś nie przyjmujemy już zamówień.",
  empty: "Koszyk jest pusty.",
  item_gone: "Jednej z pozycji nie ma już w menu.",
  item_unavailable: "Jedna z pozycji jest chwilowo niedostępna.",
  no_location: "Brakuje adresu dostawy na mapie.",
  out_of_zone: "Pod ten adres nie dojeżdżamy.",
  min_order: "Zamówienie jest poniżej minimalnej kwoty dla tej strefy.",
  bad_time: "Wybrana godzina nie jest już dostępna.",
  bad_payment: "Ta forma płatności nie jest dostępna.",
  bad_input: "Formularz zawiera błędne dane.",
  rate_limited: "Za dużo zamówień w krótkim czasie.",
  payment_failed: "Nie udało się rozpocząć płatności.",
  expired: "Czas na zapłatę za to zamówienie minął.",
  server: "Coś poszło nie tak.",
};
/** `error` is the Polish fallback; the page shows its own translation of `code`. */
export const orderFail = (code: OrderErrorCode): Failed => ({ error: failText[code], code });

async function freshCode(): Promise<string> {
  const recent = await db.list("orders", { since: new Date(Date.now() - 3 * 86400_000).toISOString() });
  for (let i = 0; i < 8; i++) {
    const code = shortCode("Z", 3);
    if (!recent.some((o) => o.code === code)) return code;
  }
  return shortCode("Z", 4);
}

/**
 * Recomputes the whole order from the database (prices, packaging, zone and fee from the pin,
 * minimum, opening hours, last order time, pause) and saves it. Online payment: with Stripe
 * configured the guest is sent to Checkout and the kitchen hears about the order once it is paid;
 * without it the order is marked paid in demo mode (provider "demo").
 */
export async function createOrder(input: OrderInput): Promise<{ order: Order; payUrl?: string } | Failed> {
  if (input.type === "delivery" && !input.address) return orderFail("no_location");
  const email = input.customer.email?.trim() || undefined;
  if (email && !emailOk(email)) return orderFail("bad_input");

  const { quote, settings } = await quoteOrder({ type: input.type, lines: input.lines, lat: input.address?.lat, lng: input.address?.lng, tip: input.tip, when: input.when }, GRACE_MIN);
  if (quote.problems.length) return orderFail(quote.problems[0]);
  if (!settings.delivery.payments.includes(input.payment)) return orderFail("bad_payment");

  const now = new Date().toISOString();
  const slot = input.when === "asap" ? undefined : quote.window.slots.find((s) => s.time === input.when);
  // a set time has to be one of the quarter hours computeQuote() offers (the hour | minute boxes show the same list)
  if (input.when !== "asap" && !slot) return orderFail("bad_time");
  const viaStripe = input.payment === "online" && stripeEnabled();
  const payment: Order["payment"] = input.payment === "online" ? (viaStripe ? { method: "online", status: "unpaid", provider: "stripe" } : { method: "online", status: "paid", provider: "demo", ref: `demo_${Date.now().toString(36)}` }) : { method: input.payment, status: "unpaid" };

  const order: Order = {
    id: uid(),
    code: await freshCode(),
    token: secret(),
    type: input.type,
    lines: quote.lines.map((l) => ({ itemId: l.itemId, ...(l.variantId ? { variantId: l.variantId } : {}), ...(l.halfId ? { halfId: l.halfId } : {}), ...(l.choice ? { choice: l.choice } : {}), ...(l.extras?.length ? { extras: l.extras } : {}), name: l.name, qty: l.qty, unitPrice: l.unitPrice, ...(l.note ? { note: l.note } : {}) })),
    subtotal: quote.subtotal,
    deliveryFee: quote.deliveryFee,
    packagingFee: quote.packagingFee,
    tip: quote.tip,
    total: quote.total,
    payment,
    customer: { name: input.customer.name, phone: prettyPhone(input.customer.phone), ...(email ? { email } : {}) },
    ...(input.type === "delivery" && input.address ? { address: { street: input.address.street, city: input.address.city, ...(input.address.postal ? { postal: input.address.postal } : {}), ...(input.address.note ? { note: input.address.note } : {}), lat: input.address.lat, lng: input.address.lng } } : {}),
    when: slot ? slot.at : "asap",
    ...(input.note ? { note: input.note } : {}),
    locale: input.locale,
    status: "new",
    history: [{ status: "new", at: now }],
    // a chosen hour is the promise from the start; "asap" gets its time when the kitchen accepts
    ...(slot ? { promisedAt: slot.at } : {}),
    createdAt: now,
    updatedAt: now,
  };

  if (viaStripe) {
    const session = await stripeCheckout(order);
    if (!session) return orderFail("payment_failed");
    order.payment.ref = session.id;
    await db.save("orders", order);
    return { order, payUrl: session.url };
  }
  await db.save("orders", order);
  await announce(order);
  return { order };
}

/** Tell the kitchen (Telegram), the guest (e-mail) and the POS about a new order — exactly once. */
async function announce(order: Order) {
  if (await kv.once(`order:announced:${order.id}`).catch(() => true)) await orderCreated(order);
}

/** Small counter per key (kv): `rateOk` asks whether another hit fits into the window, `rateHit` counts one. */
export async function rateOk(key: string, limit: number, windowMs: number): Promise<boolean> {
  const cur = await kv.get<{ n: number; start: number }>(`rl:${key}`).catch(() => null);
  return !cur || Date.now() - cur.start > windowMs || cur.n < limit;
}
export async function rateHit(key: string, windowMs: number): Promise<void> {
  const k = `rl:${key}`;
  const now = Date.now();
  const cur = await kv.get<{ n: number; start: number }>(k).catch(() => null);
  await kv.set(k, !cur || now - cur.start > windowMs ? { n: 1, start: now } : { n: cur.n + 1, start: cur.start }).catch(() => {});
}

/* ───────────────────────────── online payment (Stripe Checkout, plain fetch) ───────────────────────────── */

export const stripeEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);

type StripeSession = { id: string; url: string; payment_status: "paid" | "unpaid" | "no_payment_required"; client_reference_id?: string | null };

async function stripe<T>(path: string, params?: Record<string, string>): Promise<T | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`https://api.stripe.com/v1/${path}`, {
      method: params ? "POST" : "GET",
      headers: { Authorization: `Bearer ${key}`, ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: params ? new URLSearchParams(params).toString() : undefined,
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    });
    const json = (await res.json()) as T & { error?: { message?: string } };
    if (!res.ok) {
      console.error("[stripe]", path.split("/")[0], res.status, json.error?.message);
      return null;
    }
    return json;
  } catch (e) {
    console.error("[stripe]", (e as Error).message);
    return null;
  }
}

function stripeCheckout(order: Order) {
  return stripe<StripeSession>("checkout/sessions", {
    mode: "payment",
    // both ways back land on the payment page, which checks with Stripe before it says anything
    success_url: abs(`/pay/${order.token}?r=ok`),
    cancel_url: abs(`/pay/${order.token}?r=cancel`),
    client_reference_id: order.id,
    "metadata[order]": order.code,
    locale: order.locale,
    ...(order.customer.email ? { customer_email: order.customer.email } : {}),
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "pln",
    "line_items[0][price_data][unit_amount]": String(order.total),
    "line_items[0][price_data][product_data][name]": `Zamkowa — zamówienie ${order.code}`,
    expires_at: String(Math.floor(Date.now() / 1000) + 45 * 60),
  });
}

async function markPaid(order: Order, provider: string, ref?: string): Promise<Order> {
  const now = new Date().toISOString();
  const updated = await db.update("orders", order.id, (o) => {
    if (o.payment.status !== "unpaid") return;
    o.payment = { ...o.payment, status: "paid", provider, ...(ref ? { ref } : {}) };
    o.updatedAt = now;
  });
  if (!updated) return order;
  await announce(updated);
  return updated;
}

/**
 * Webhook-free confirmation: ask Stripe about the Checkout Session stored on the order and, when it
 * is paid, mark the order paid and announce it. Safe to call often (the tracking page does).
 */
export async function confirmOnlinePayment(order: Order): Promise<Order> {
  if (order.payment.method !== "online" || order.payment.status !== "unpaid" || order.payment.provider !== "stripe" || !order.payment.ref) return order;
  const session = await stripe<StripeSession>(`checkout/sessions/${encodeURIComponent(order.payment.ref)}`);
  if (!session || session.payment_status !== "paid" || session.client_reference_id !== order.id) return order;
  return markPaid(order, "stripe", session.id);
}

/** The same check starting from the session id Stripe puts into a return URL (GET /api/orders/paid). */
export async function confirmStripeSession(sessionId: string): Promise<Order | undefined> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return undefined;
  const order = await db.find("orders", (o) => o.payment.ref === sessionId);
  return order ? confirmOnlinePayment(order) : undefined;
}

/**
 * How long an unpaid online order may still be paid: an "asap" order for an hour after it was
 * placed, one for a set time until that time. After that the kitchen would get it too late.
 */
const PAY_WINDOW_MS = 60 * 60_000;
export const payExpired = (o: Order, now = Date.now()) => !isOpenOrder(o) || (o.when === "asap" ? now - Date.parse(o.createdAt) > PAY_WINDOW_MS : now > Date.parse(o.when));

/**
 * Where the payment of an order stands, as the payment page (/pay/<token>) tells the guest:
 * `offline` is an order paid at the door (cash, card on delivery), refunded or otherwise not the
 * payment page's business: it shows the tracking page instead.
 */
export type PayState = "paid" | "unpaid" | "expired" | "offline";
export function payState(o: Order): PayState {
  if (o.payment.method !== "online" || o.payment.status === "refunded") return "offline";
  if (o.payment.status === "paid") return "paid";
  return payExpired(o) ? "expired" : "unpaid";
}

/** "Zapłać teraz" (tracking page, payment page) for an unpaid online order: a fresh Checkout link, or the demo payment. */
export async function payAgain(order: Order): Promise<{ url?: string; paid?: boolean } | Failed> {
  if (order.payment.method !== "online" || order.payment.status !== "unpaid" || !isOpenOrder(order)) return { paid: order.payment.status === "paid" };
  if (payExpired(order)) return orderFail("expired");
  if (!stripeEnabled()) {
    await markPaid(order, "demo", `demo_${Date.now().toString(36)}`);
    return { paid: true };
  }
  const confirmed = await confirmOnlinePayment(order);
  if (confirmed.payment.status === "paid") return { paid: true };
  const session = await stripeCheckout(order);
  if (!session) return orderFail("payment_failed");
  await db.update("orders", order.id, (o) => {
    o.payment = { ...o.payment, provider: "stripe", ref: session.id };
  });
  return { url: session.url };
}

/**
 * The guest gave up on paying online and pays at the door instead (cash or card on delivery):
 * the open Checkout Session is closed first, so it can no longer take money, and the kitchen
 * hears about the order now, the way it would have about any order paid at the door.
 */
export async function payAtDoor(order: Order, method: Exclude<PaymentMethod, "online">): Promise<Order | Failed> {
  if (order.payment.method !== "online") return order.payment.method === method ? order : orderFail("bad_payment");
  if (order.payment.status === "paid") return order;
  if (order.payment.status !== "unpaid") return orderFail("bad_payment");
  if (payExpired(order)) return orderFail("expired");
  const settings = await db.settings();
  if (!settings.delivery.payments.includes(method)) return orderFail("bad_payment");
  // money that reached Stripe in the meantime wins
  const confirmed = await confirmOnlinePayment(order);
  if (confirmed.payment.status === "paid") return confirmed;
  if (order.payment.provider === "stripe" && order.payment.ref) await stripe<StripeSession>(`checkout/sessions/${encodeURIComponent(order.payment.ref)}/expire`, {});
  const now = new Date().toISOString();
  const updated = await db.update("orders", order.id, (o) => {
    if (o.payment.method !== "online" || o.payment.status !== "unpaid") return;
    o.payment = { method, status: "unpaid" };
    o.updatedAt = now;
  });
  if (!updated) return orderFail("server");
  if (updated.payment.method === "online") return orderFail("server");
  await announce(updated);
  return updated;
}

/* ───────────────────────────── what the guest may see ───────────────────────────── */

export type TrackView = {
  code: string;
  type: Order["type"];
  status: OrderStatus;
  when: string;
  createdAt: string;
  promisedAt?: string;
  /** minutes the kitchen usually needs — shown while the order waits to be accepted */
  estimateMin?: number;
  lines: { name: string; qty: number; unitPrice: number; note?: string }[];
  subtotal: number;
  packagingFee: number;
  deliveryFee: number;
  tip: number;
  total: number;
  payment: { method: PaymentMethod; status: Order["payment"]["status"]; demo: boolean };
  customer: { name: string };
  address?: { street: string; city: string; note?: string; lat?: number; lng?: number };
  note?: string;
  history: { status: OrderStatus; at: string }[];
  restaurant: { name: string; phone: string; street: string; city: string; lat: number; lng: number };
  /** the phone number is included only while the driver is on the way */
  driver?: { name: string; vehicle?: string; phone?: string };
  delivery?: NonNullable<Order["delivery"]>;
  /** sample order from the seed */
  demo: boolean;
  /** server clock, so a phone with a wrong clock still counts the minutes right */
  now: string;
};

/**
 * A sample order that nobody is driving would sit still forever. While no phone reports a position
 * the demo order drives its route in a loop — computed from the clock, nothing is written.
 */
function demoDrive(order: Order): Order {
  const d = order.delivery;
  if (!order.demo || order.status !== "on_the_way" || !d?.route || d.route.length < 2) return order;
  // a phone (real GPS or the driver app's simulation) reported a moment ago: show that, not the loop
  if (d.updatedAt && Date.now() - Date.parse(d.updatedAt) < 25_000) return order;
  const total = routeLength(d.route);
  const speed = (AVG_KMH * 1000) / 3600;
  const drive = total / speed;
  const t = (Date.now() / 1000) % (drive + 14);
  const along = Math.min(total, t * speed);
  const p = pointAlong(d.route, along);
  const left = Math.round(total - along);
  const etaMin = minutesFor(left);
  return {
    ...order,
    promisedAt: new Date(Date.now() + etaMin * 60000).toISOString(),
    delivery: { ...d, lat: p.lat, lng: p.lng, heading: p.heading, speed, updatedAt: new Date().toISOString(), distanceM: left, etaMin },
  };
}

export async function trackView(source: Order): Promise<TrackView> {
  const order = demoDrive(source);
  const [settings, driver] = await Promise.all([db.settings(), order.driverId ? db.get("drivers", order.driverId) : undefined]);
  const moving = order.status === "on_the_way";
  const c = settings.contact;
  return {
    code: order.code,
    type: order.type,
    status: order.status,
    when: order.when,
    createdAt: order.createdAt,
    promisedAt: order.promisedAt,
    estimateMin: order.status === "new" && !order.promisedAt ? await defaultEtaMin(order) : undefined,
    lines: order.lines.map((l) => ({ name: l.name, qty: l.qty, unitPrice: l.unitPrice, note: l.note })),
    subtotal: order.subtotal,
    packagingFee: order.packagingFee ?? 0,
    deliveryFee: order.deliveryFee,
    tip: order.tip,
    total: order.total,
    payment: { method: order.payment.method, status: order.payment.status, demo: order.payment.provider === "demo" },
    customer: { name: order.customer.name },
    address: order.address ? { street: order.address.street, city: order.address.city, note: order.address.note, lat: order.address.lat, lng: order.address.lng } : undefined,
    note: order.note,
    history: order.history.map((h) => ({ status: h.status, at: h.at })),
    restaurant: { name: settings.name, phone: c.phone, street: c.street, city: c.city, lat: c.lat, lng: c.lng },
    driver: driver && (moving || order.status === "delivered") ? { name: driver.name, vehicle: driver.vehicle, phone: moving ? driver.phone : undefined } : undefined,
    delivery: moving ? order.delivery : order.delivery ? { startedAt: order.delivery.startedAt, deliveredAt: order.delivery.deliveredAt } : undefined,
    demo: Boolean(order.demo),
    now: new Date().toISOString(),
  };
}

/* ───────────────────────────── the driver's phone ───────────────────────────── */

export type DriverOrder = {
  id: string;
  code: string;
  status: OrderStatus;
  address?: Order["address"];
  customer: { name: string; phone: string };
  lines: { name: string; qty: number; note?: string }[];
  note?: string;
  total: number;
  /** the guest's tip for the driver, part of `total` (and of `toCollect` when paid at the door) */
  tip: number;
  payment: { method: PaymentMethod; status: Order["payment"]["status"] };
  /** grosze the driver has to take at the door (0 = already paid) */
  toCollect: number;
  when: string;
  promisedAt?: string;
  createdAt: string;
  /** straight-line metres from the restaurant to the door */
  distanceM?: number;
  delivery?: Order["delivery"];
  demo?: boolean;
};

export type DriverView = {
  me: { id: string; name: string; vehicle?: string };
  restaurant: { name: string; phone: string; street: string; city: string; lat: number; lng: number };
  mine: DriverOrder[];
  pool: DriverOrder[];
  /** `tips`: what guests left for this driver today, online and at the door */
  today: { delivered: number; cash: number; tips: number };
  now: string;
};

const LIST_SINCE = () => new Date(Date.now() - 30 * 86400_000).toISOString();
const driverBy = (d: Driver) => `driver:${d.id}`;

function driverOrder(o: Order, s: Settings): DriverOrder {
  const a = o.address;
  return {
    id: o.id,
    code: o.code,
    status: o.status,
    address: a,
    customer: { name: o.customer.name, phone: o.customer.phone },
    lines: o.lines.map((l) => ({ name: l.name, qty: l.qty, note: l.note })),
    note: o.note,
    total: o.total,
    tip: o.tip ?? 0,
    payment: { method: o.payment.method, status: o.payment.status },
    toCollect: o.payment.status === "unpaid" && o.payment.method !== "online" ? o.total : 0,
    when: o.when,
    promisedAt: o.promisedAt,
    createdAt: o.createdAt,
    distanceM: a && typeof a.lat === "number" && typeof a.lng === "number" ? Math.round(haversine(s.contact, { lat: a.lat, lng: a.lng })) : undefined,
    delivery: o.delivery,
    demo: o.demo,
  };
}

export async function driverView(driver: Driver): Promise<DriverView> {
  const [orders, s] = await Promise.all([db.list("orders", { since: LIST_SINCE() }), db.settings()]);
  const rank: Partial<Record<OrderStatus, number>> = { on_the_way: 0, ready: 1, preparing: 2, accepted: 3, new: 4 };
  const sort = (a: Order, b: Order) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || (a.promisedAt ?? a.createdAt).localeCompare(b.promisedAt ?? b.createdAt);
  const delivery = orders.filter((o) => o.type === "delivery");
  const today = local().date;
  const done = delivery.filter((o) => o.driverId === driver.id && o.status === "delivered" && o.delivery?.deliveredAt && local(o.delivery.deliveredAt).date === today);
  const c = s.contact;
  return {
    me: { id: driver.id, name: driver.name, vehicle: driver.vehicle },
    restaurant: { name: s.name, phone: c.phone, street: c.street, city: c.city, lat: c.lat, lng: c.lng },
    mine: delivery.filter((o) => o.driverId === driver.id && isOpenOrder(o)).sort(sort).map((o) => driverOrder(o, s)),
    pool: delivery.filter((o) => !o.driverId && ["ready", "accepted", "preparing"].includes(o.status)).sort(sort).map((o) => driverOrder(o, s)),
    today: { delivered: done.length, cash: done.filter((o) => o.payment.method === "cash" && o.delivery?.cashCollected).reduce((sum, o) => sum + o.total, 0), tips: done.reduce((sum, o) => sum + (o.tip ?? 0), 0) },
    now: new Date().toISOString(),
  };
}

type Problem = { error: string };

/** "Biorę": the order joins the driver's own list. */
export async function driverTake(driver: Driver, orderId: string): Promise<Order | Problem> {
  const order = await db.get("orders", orderId);
  if (!order || order.type !== "delivery" || !isOpenOrder(order)) return { error: "Tego kursu już nie ma." };
  if (order.driverId && order.driverId !== driver.id) return { error: "Ten kurs wziął już ktoś inny." };
  return (await assignDriver(orderId, driver.id)) ?? { error: "Tego kursu już nie ma." };
}

/** Give a course back to the pool (only before START). */
export async function driverRelease(driver: Driver, orderId: string): Promise<Order | Problem> {
  const order = await db.get("orders", orderId);
  if (!order || order.driverId !== driver.id) return { error: "To nie Twój kurs." };
  if (order.status === "on_the_way") return { error: "Kurs jest już w drodze." };
  return (await assignDriver(orderId, undefined)) ?? { error: "Tego kursu już nie ma." };
}

/**
 * START: the order goes "on the way" (the guest gets the e-mail and the live map), the route from
 * the driver's position — or from the restaurant — to the door is stored on the order.
 */
export async function driverStart(driver: Driver, orderId: string, pos?: LatLng): Promise<Order | Problem> {
  let order = await db.get("orders", orderId);
  if (!order || order.type !== "delivery" || !isOpenOrder(order)) return { error: "Tego kursu już nie ma." };
  if (order.driverId && order.driverId !== driver.id) return { error: "Ten kurs ma już innego kierowcę." };
  if (order.status === "on_the_way") return order;
  if (order.status === "new") return { error: "Kuchnia jeszcze nie przyjęła tego zamówienia." };
  if (order.status === "accepted" || order.status === "preparing") {
    // the driver has the bag in hand: the kitchen simply did not tap "Gotowe"
    const ready = await setOrderStatus(order.id, "ready", { by: driverBy(driver) });
    if ("error" in ready) return ready;
    order = ready;
  }
  const s = await db.settings();
  const a = order.address;
  const dest = a && typeof a.lat === "number" && typeof a.lng === "number" ? { lat: a.lat, lng: a.lng } : undefined;
  const origin = { lat: s.contact.lat, lng: s.contact.lng };
  // a fix far from the restaurant means the driver really starts from somewhere else
  const from = pos && haversine(pos, origin) > 150 ? pos : origin;
  const info = dest ? await routeBetween(from, dest) : undefined;
  const now = new Date().toISOString();
  await db.update("orders", order.id, (o) => {
    o.delivery = { ...o.delivery, lat: from.lat, lng: from.lng, updatedAt: now, ...(info ? { route: info.route, distanceM: info.distanceM, etaMin: info.durationMin } : {}) };
  });
  return setOrderStatus(order.id, "on_the_way", { by: driverBy(driver), driverId: driver.id, etaMin: info?.durationMin });
}

/** A GPS fix from the driver's phone: where the driver is, how far and how long to every door on the way. */
export async function driverPosition(driver: Driver, pos: LatLng & { heading?: number; speed?: number }): Promise<{ orders: { id: string; etaMin: number; distanceM: number }[] }> {
  const now = new Date().toISOString();
  await db.update("drivers", driver.id, (d) => {
    d.lat = pos.lat;
    d.lng = pos.lng;
    d.lastSeenAt = now;
  });
  const moving = (await db.list("orders", { since: LIST_SINCE() })).filter((o) => o.driverId === driver.id && o.status === "on_the_way");
  const out: { id: string; etaMin: number; distanceM: number }[] = [];
  for (const m of moving) {
    await db.update("orders", m.id, (o) => {
      if (o.status !== "on_the_way") return;
      const a = o.address;
      const dest = a && typeof a.lat === "number" && typeof a.lng === "number" ? { lat: a.lat, lng: a.lng } : undefined;
      const distanceM = metresLeft(o.delivery?.route, pos, dest);
      const etaMin = minutesFor(distanceM);
      o.delivery = { ...o.delivery, lat: pos.lat, lng: pos.lng, updatedAt: now, distanceM, etaMin, ...(typeof pos.heading === "number" ? { heading: Math.round(pos.heading) } : {}), ...(typeof pos.speed === "number" ? { speed: Math.round(pos.speed * 10) / 10 } : {}) };
      if (dest) o.promisedAt = new Date(Date.now() + etaMin * 60000).toISOString();
      o.updatedAt = now;
      out.push({ id: o.id, etaMin, distanceM });
    });
  }
  return { orders: out };
}

/** "Dostarczone" — with the driver's word that the cash was taken. */
export async function driverDeliver(driver: Driver, orderId: string, cashCollected: boolean): Promise<Order | Problem> {
  const order = await db.get("orders", orderId);
  if (!order || order.driverId !== driver.id) return { error: "To nie Twój kurs." };
  if (order.status === "delivered") return order;
  if (order.status !== "on_the_way" && order.status !== "ready") return { error: "Ten kurs nie jest jeszcze w drodze." };
  await db.update("orders", order.id, (o) => {
    o.delivery = { ...o.delivery, cashCollected: o.payment.method === "cash" ? cashCollected : false };
  });
  return setOrderStatus(order.id, "delivered", { by: driverBy(driver) });
}

/* ───────────────────────────── the panel ───────────────────────────── */

export type AdminBoard = {
  /** open orders + today's finished ones, oldest first */
  orders: Order[];
  drivers: Pick<Driver, "id" | "name" | "phone" | "vehicle" | "active" | "lat" | "lng" | "lastSeenAt">[];
  delivery: Pick<Settings["delivery"], "enabled" | "paused" | "pauseNote" | "delayMin" | "prepMin" | "lastOrderTime">;
  pickup: Settings["pickup"];
  restaurant: { lat: number; lng: number; name: string };
  onlinePayments: "stripe" | "demo";
  now: string;
};

export async function adminBoard(): Promise<AdminBoard> {
  const [orders, drivers, s] = await Promise.all([db.list("orders", { since: LIST_SINCE() }), db.list("drivers"), db.settings()]);
  const today = local().date;
  const lastAt = (o: Order) => o.history[o.history.length - 1]?.at ?? o.updatedAt;
  return {
    orders: orders.filter((o) => isOpenOrder(o) || local(lastAt(o)).date === today).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    drivers: drivers.map((d) => ({ id: d.id, name: d.name, phone: d.phone, vehicle: d.vehicle, active: d.active, lat: d.lat, lng: d.lng, lastSeenAt: d.lastSeenAt })),
    delivery: { enabled: s.delivery.enabled, paused: s.delivery.paused, pauseNote: s.delivery.pauseNote, delayMin: s.delivery.delayMin, prepMin: s.delivery.prepMin, lastOrderTime: s.delivery.lastOrderTime },
    pickup: s.pickup,
    restaurant: { lat: s.contact.lat, lng: s.contact.lng, name: s.name },
    onlinePayments: stripeEnabled() ? "stripe" : "demo",
    now: new Date().toISOString(),
  };
}
