/**
 * What an order costs and when it can be made — pure, so the ordering page shows the numbers at
 * once and the server (lib/orders.ts → quoteOrder / createOrder) recomputes exactly the same thing
 * from the database before anything is saved. The browser's own result is never trusted.
 */
import { openState } from "@/lib/hours";
import { packagingOf } from "@/lib/menu";
import type { DeliveryZone, MenuItem, PaymentMethod, Settings } from "@/lib/types";
import { clamp, haversine, local, toMin, fromMin } from "@/lib/util";

/** The slice of the settings the ordering page needs (nothing secret in it). */
export type OrderSettings = {
  name: string;
  contact: Pick<Settings["contact"], "phone" | "street" | "postal" | "city" | "lat" | "lng">;
  hours: Settings["hours"];
  specialDays: Settings["specialDays"];
  delivery: Settings["delivery"];
  pickup: Settings["pickup"];
};

export const orderSettings = (s: Settings): OrderSettings => ({
  name: s.name,
  contact: { phone: s.contact.phone, street: s.contact.street, postal: s.contact.postal, city: s.contact.city, lat: s.contact.lat, lng: s.contact.lng },
  hours: s.hours,
  specialDays: s.specialDays,
  delivery: s.delivery,
  pickup: s.pickup,
});

export type OrderType = "delivery" | "pickup";
export type LineIn = { itemId: string; variantId?: string; qty: number; note?: string };
export type QuoteIn = { type: OrderType; lines: LineIn[]; lat?: number | null; lng?: number | null; tip?: number; /** "asap" or a slot "HH:mm" */ when?: string };

/** Machine-readable reasons an order cannot be made; the page translates them (dict order.errors). */
export const orderErrorCodes = ["paused", "delivery_off", "pickup_off", "closed", "too_late", "empty", "item_gone", "item_unavailable", "no_location", "out_of_zone", "min_order", "bad_time", "bad_payment", "bad_input", "rate_limited", "payment_failed", "server"] as const;
export type OrderErrorCode = (typeof orderErrorCodes)[number];

export type QuoteLine = { key: string; itemId: string; variantId?: string; /** Polish name + variant: the snapshot stored on the order */ name: string; qty: number; unitPrice: number; packaging: number; note?: string };

export type Slot = { time: string; at: string };
export type OrderWindow = {
  /** the restaurant is open at this moment */
  open: boolean;
  /** "as soon as possible" can be ordered right now */
  asap: boolean;
  /** times that can still be picked today */
  slots: Slot[];
  /** minutes from now until an "asap" order arrives / is ready */
  leadMin: number;
  /** why nothing can be ordered (no asap, no slots) */
  reason?: "closed" | "too_late";
  /** closing time of the current service day, "22:00" */
  closes?: string;
  nextOpen?: { date: string; time: string };
};

export type Quote = {
  lines: QuoteLine[];
  /** basket lines that cannot be ordered any more (taken off the menu, sold out) */
  gone: { key: string; itemId: string; reason: "item_gone" | "item_unavailable" }[];
  subtotal: number;
  packagingFee: number;
  deliveryFee: number;
  tip: number;
  total: number;
  distanceM?: number;
  zone?: DeliveryZone;
  /** the basket reached delivery.freeFrom */
  freeDelivery: boolean;
  /** grosze missing to the zone's minimum order (0 = fine) */
  missingToMin: number;
  /** grosze missing to free delivery (0 = not offered or already free) */
  missingToFree: number;
  window: OrderWindow;
  /** what stops the order, most important first; empty = it can be placed */
  problems: OrderErrorCode[];
};

export const lineKey = (itemId: string, variantId?: string) => (variantId ? `${itemId}:${variantId}` : itemId);

/** "Prosciutto ø 40 cm", "Zbójnicki — zestaw z frytkami", "Coca-Cola 0,85 l" */
export function lineName(item: MenuItem, variantId?: string): string {
  const name = item.name.pl || item.name.en || "";
  const label = item.variants?.find((v) => v.id === variantId)?.label.pl;
  if (label) return /^[ø\d]/i.test(label) ? `${name} ${label}` : `${name} — ${label}`;
  return item.size ? `${name} ${item.size}` : name;
}

/** The first zone whose radius reaches the address; undefined = we do not deliver there. */
export function zoneFor(zones: DeliveryZone[], distanceM: number): DeliveryZone | undefined {
  return [...zones].sort((a, b) => a.radiusKm - b.radiusKm).find((z) => z.radiusKm * 1000 >= distanceM);
}

const STEP = 15;

/**
 * When can this kind of order be made today? "asap" while the kitchen takes orders, plus 15-minute
 * slots from now + preparation (+ the drive) until the last order time (delivery) or closing (pickup).
 * Before opening on a working day only the slots are offered. `graceMin` lets the server accept a
 * slot that was still on the list that many minutes ago (the guest opened the page, then filled in
 * the form); the page and the hour | minute boxes always call it with 0.
 */
export function orderWindow(s: OrderSettings, type: OrderType, at: number = Date.now(), travelMin = 0, graceMin = 0): OrderWindow {
  const now = local(at);
  const st = openState(s, at);
  const leadMin = (type === "delivery" ? s.delivery.prepMin + travelMin : s.pickup.prepMin) + s.delivery.delayMin;
  const out: OrderWindow = { open: st.open, asap: false, slots: [], leadMin, nextOpen: st.nextOpen };

  // the service day in minutes from today's midnight (closing may run past 1440)
  const todayOpen = toMin(st.today.open);
  let from: number;
  /** when the doors of this service day opened (or will): the list of slots never started earlier than that */
  let opened: number;
  let close: number;
  let lastOrder = toMin(s.delivery.lastOrderTime);
  if (st.open) {
    from = now.minutes;
    close = now.minutes + (st.closesInMin ?? 0);
    const afterMidnight = st.today.closed || now.minutes < todayOpen; // still inside yesterday's late hours
    opened = afterMidnight ? -Infinity : todayOpen;
    if (afterMidnight) {
      if (lastOrder > close) lastOrder = -1; // it was yesterday evening
    } else if (lastOrder < todayOpen) lastOrder += 1440;
  } else if (st.nextOpen && st.nextOpen.date === now.date) {
    from = toMin(st.nextOpen.time);
    opened = from;
    close = toMin(st.today.close) <= todayOpen ? toMin(st.today.close) + 1440 : toMin(st.today.close);
    if (lastOrder < todayOpen) lastOrder += 1440;
  } else {
    return { ...out, reason: "closed" };
  }
  out.closes = fromMin(close);
  const end = type === "delivery" ? Math.min(close, lastOrder) : close;

  out.asap = st.open && (type === "delivery" ? now.minutes <= end : now.minutes + leadMin <= end);

  // the grace looks back in time, but never to before the doors opened: a quarter no guest was ever offered stays refused
  const first = Math.ceil((Math.max(from - graceMin, opened) + leadMin) / STEP) * STEP;
  const base = Math.floor(at / 60000) * 60000;
  for (let m = first; m <= end && out.slots.length < 80; m += STEP) out.slots.push({ time: fromMin(m), at: new Date(base + (m - now.minutes) * 60000).toISOString() });

  if (!out.asap && !out.slots.length) out.reason = st.open || from > now.minutes ? "too_late" : "closed";
  return out;
}

/** Everything about a basket: lines with today's prices, fees, the zone, the time window, what is wrong. */
export function computeQuote(input: QuoteIn, s: OrderSettings, items: MenuItem[], at: number = Date.now(), graceMin = 0): Quote {
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines: QuoteLine[] = [];
  const gone: Quote["gone"] = [];

  for (const l of input.lines) {
    const item = byId.get(l.itemId);
    const hasVariants = Boolean(item?.variants?.length);
    const variant = hasVariants ? item!.variants!.find((v) => v.id === l.variantId) : undefined;
    const key = lineKey(l.itemId, l.variantId);
    if (!item || !item.orderable || (hasVariants && !variant)) {
      gone.push({ key, itemId: l.itemId, reason: "item_gone" });
      continue;
    }
    if (!item.available) {
      gone.push({ key, itemId: l.itemId, reason: "item_unavailable" });
      continue;
    }
    const qty = clamp(Math.round(Number(l.qty) || 0), 1, 30);
    const variantId = variant?.id;
    const existing = lines.find((x) => x.key === lineKey(item.id, variantId));
    if (existing) {
      existing.qty = Math.min(30, existing.qty + qty);
      continue;
    }
    lines.push({ key: lineKey(item.id, variantId), itemId: item.id, variantId, name: lineName(item, variantId), qty, unitPrice: variant?.price ?? item.price, packaging: packagingOf(item, variantId), note: l.note?.trim().slice(0, 140) || undefined });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const packagingFee = lines.reduce((sum, l) => sum + l.packaging * l.qty, 0);
  const problems: OrderErrorCode[] = [];

  if (s.delivery.paused) problems.push("paused");
  if (input.type === "delivery" && !s.delivery.enabled) problems.push("delivery_off");
  if (input.type === "pickup" && !s.pickup.enabled) problems.push("pickup_off");

  let zone: DeliveryZone | undefined;
  let distanceM: number | undefined;
  let deliveryFee = 0;
  let freeDelivery = false;
  let missingToMin = 0;
  let missingToFree = 0;
  const located = input.type === "delivery" && typeof input.lat === "number" && typeof input.lng === "number" && Number.isFinite(input.lat) && Number.isFinite(input.lng);
  if (located) {
    distanceM = Math.round(haversine(s.contact, { lat: input.lat as number, lng: input.lng as number }));
    zone = zoneFor(s.delivery.zones, distanceM);
    if (zone) {
      freeDelivery = s.delivery.freeFrom > 0 && subtotal >= s.delivery.freeFrom;
      deliveryFee = freeDelivery ? 0 : zone.fee;
      missingToMin = Math.max(0, zone.minOrder - subtotal);
      if (s.delivery.freeFrom > 0 && zone.fee > 0 && !freeDelivery) missingToFree = s.delivery.freeFrom - subtotal;
    }
  }

  const window = orderWindow(s, input.type, at, zone?.etaMin ?? 0, graceMin);
  if (!window.asap && !window.slots.length) problems.push(window.reason ?? "closed");

  if (!lines.length && !gone.length) problems.push("empty");
  if (gone.length) problems.push(gone[0].reason);
  if (input.type === "delivery") {
    if (!located) problems.push("no_location");
    else if (!zone) problems.push("out_of_zone");
    else if (lines.length && missingToMin > 0) problems.push("min_order");
  }
  if (input.when && (window.asap || window.slots.length)) {
    if (input.when === "asap" ? !window.asap : !window.slots.some((x) => x.time === input.when)) problems.push("bad_time");
  }

  const tip = input.type === "delivery" ? clamp(Math.round(Number(input.tip) || 0), 0, 20000) : 0;
  return { lines, gone, subtotal, packagingFee, deliveryFee, tip, total: subtotal + packagingFee + deliveryFee + tip, distanceM, zone, freeDelivery, missingToMin, missingToFree, window, problems };
}

/** 9 digits, optionally with +48 / 0048 and any spacing. */
export const phoneOk = (raw: string) => /^(?:\+?48|0048)?\d{9}$/.test(raw.replace(/[\s().-]/g, ""));
export const emailOk = (raw: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());

export const paymentIcon: Record<PaymentMethod, "cash" | "card" | "wallet"> = { cash: "cash", card_on_delivery: "card", online: "wallet" };
