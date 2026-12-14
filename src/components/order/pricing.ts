/**
 * What an order costs and when it can be made — pure, so the ordering page shows the numbers at
 * once and the server (lib/orders.ts → quoteOrder / createOrder) recomputes exactly the same thing
 * from the database before anything is saved. The browser's own result is never trusted.
 */
import { openState } from "@/lib/hours";
import { packagingOf } from "@/lib/menu";
import type { DeliveryZone, MenuChoice, MenuItem, MenuVariant, PaymentMethod, Settings } from "@/lib/types";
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
/**
 * `halfId` makes the line a half-and-half pizza: the pizza on the other half, in the size `variantId` names.
 * `choice` is the picked MenuChoice of the dish (a sauce: which one); `extras` are toppings priced into
 * the line, "itemId:choiceId" each (see options below).
 */
export type LineIn = { itemId: string; variantId?: string; halfId?: string; choice?: string; extras?: string[]; qty: number; note?: string };
export type QuoteIn = { type: OrderType; lines: LineIn[]; lat?: number | null; lng?: number | null; tip?: number; /** "asap" or a slot "HH:mm" */ when?: string };

/**
 * The driver's tip: offered as these chips at the till (grosze), stored on the order, part of the
 * total. Delivery only; the server takes whole złoty up to TIP_MAX and nothing else.
 */
export const TIP_CHOICES = [0, 500, 1000, 1500] as const;
export const TIP_MAX = 5000;
/** what a tip of any shape becomes: whole złoty, 0 … TIP_MAX, 0 for a pickup */
export const tipFor = (type: OrderType, raw: unknown): number => (type === "delivery" ? clamp(Math.round((Number(raw) || 0) / 100) * 100, 0, TIP_MAX) : 0);

/** Machine-readable reasons an order cannot be made; the page translates them (dict order.errors). */
export const orderErrorCodes = ["paused", "delivery_off", "pickup_off", "closed", "too_late", "empty", "item_gone", "item_unavailable", "no_location", "out_of_zone", "min_order", "bad_time", "bad_payment", "bad_input", "rate_limited", "payment_failed", "expired", "server"] as const;
export type OrderErrorCode = (typeof orderErrorCodes)[number];

export type QuoteLine = { key: string; itemId: string; variantId?: string; /** a half-and-half: the other pizza */ halfId?: string; choice?: string; /** sorted, without repeats */ extras?: string[]; /** Polish name + variant (+ choice and toppings): the snapshot stored on the order */ name: string; qty: number; /** the dish and its toppings, one piece */ unitPrice: number; packaging: number; note?: string };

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
  gone: { key: string; itemId: string; halfId?: string; reason: "item_gone" | "item_unavailable" }[];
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

/**
 * A basket line's name for itself: "pizza-roma:b", for a half-and-half "pizza-fungi+pizza-roma:b",
 * with a choice "sos:a~czosnkowy", with toppings "pizza-roma:b&dodatek-warzywny:cebula,…".
 * The two pizzas of a half-and-half always stand in one order (the smaller id first), so
 * "½ A + ½ B" and "½ B + ½ A" are the same line; so are the same toppings picked in any order.
 */
export const lineKey = (itemId: string, variantId?: string, halfId?: string, choice?: string, extras?: readonly string[]) => {
  const id = halfId && halfId !== itemId ? halfPair(itemId, halfId).join("+") : itemId;
  const tops = normExtras(extras);
  return `${variantId ? `${id}:${variantId}` : id}${choice ? `~${choice}` : ""}${tops.length ? `&${tops.join(",")}` : ""}`;
};

/* ── options: a choice to pick, toppings on a dish, a sauce beside it ──
   The menu says it with three optional fields (lib/types.ts): `choices` (pick one), `extraFor`
   (a topping for the dishes of these categories, priced into their line in their size) and
   `sideFor` (offered beside those dishes as a line of its own). */

/** At most this many toppings on one dish. */
export const MAX_EXTRAS = 8;
/** toppings as a set: no repeats, one order, at most MAX_EXTRAS */
export const normExtras = (extras?: readonly string[]) => [...new Set(extras ?? [])].filter(Boolean).sort().slice(0, MAX_EXTRAS);
/** "dodatek-warzywny:cebula" → its two halves */
export const splitExtra = (key: string): [string, string | undefined] => {
  const at = key.indexOf(":");
  return at < 0 ? [key, undefined] : [key.slice(0, at), key.slice(at + 1)];
};
/** a topping, not a dish: picked on a dish, never ordered on its own */
export const isExtra = (item: MenuItem) => Boolean(item.extraFor?.length);
/** the toppings offered on this dish */
export const extrasOf = (dish: MenuItem, items: readonly MenuItem[]) => items.filter((x) => x.orderable && x.id !== dish.id && x.extraFor?.includes(dish.categoryId));
/** what is offered beside this dish as a line of its own (a sauce next to a pizza) */
export const sidesOf = (dish: MenuItem, items: readonly MenuItem[]) => items.filter((x) => x.orderable && x.id !== dish.id && !isExtra(x) && x.sideFor?.includes(dish.categoryId));
/** a tap on "add" asks first: there is something to pick (a sauce) or toppings to put on it (a pizza) */
export const asksOptions = (dish: MenuItem, items: readonly MenuItem[]) => dish.orderable && !isExtra(dish) && (Boolean(dish.choices?.length) || extrasOf(dish, items).length > 0);

const sizeNums = (text: string | undefined) => (text ?? "").match(/\d+/g)?.join(" ") ?? "";
/**
 * The size of a topping that goes with this dish: the one whose label has the dish's numbers
 * ("do ø 40 cm" for "ø 40 cm"), else the one with the same id, else the same place in the list,
 * else the first.
 */
export function extraVariant(x: MenuItem, dish: MenuItem, variant?: MenuVariant): MenuVariant | undefined {
  if (!x.variants?.length) return undefined;
  const nums = sizeNums(variant?.label.pl ?? dish.size);
  const at = dish.variants?.findIndex((v) => v.id === variant?.id) ?? -1;
  return (nums && x.variants.find((v) => sizeNums(v.label.pl) === nums)) || x.variants.find((v) => v.id === variant?.id) || (at >= 0 ? x.variants[at] : undefined) || x.variants[0];
}
/** what a topping costs on this dish in this size */
export const extraPrice = (x: MenuItem, dish: MenuItem, variant?: MenuVariant) => extraVariant(x, dish, variant)?.price ?? x.price;

/** where a topping stands in the menu: its group, then its place among the choices */
export const extraRank = (x: MenuItem, c?: MenuChoice) => x.order * 1000 + (c ? (x.choices?.indexOf(c) ?? 0) : 0);

type Picked = { choice?: MenuChoice; extras: { key: string; item: MenuItem; choice?: MenuChoice; price: number }[] };
/** The choice and the toppings of a line checked against today's menu: a choice that is gone, or a topping that does not belong on this dish, makes the line gone. */
function pickedOf(l: LineIn, dish: MenuItem, variant: MenuVariant | undefined, byId: Map<string, MenuItem>): Picked | "item_gone" | "item_unavailable" {
  let choice: MenuChoice | undefined;
  if (l.choice) {
    choice = dish.choices?.find((c) => c.id === l.choice);
    if (!choice) return "item_gone";
  }
  const extras: Picked["extras"] = [];
  for (const key of normExtras(l.extras)) {
    const [xid, cid] = splitExtra(key);
    const x = byId.get(xid);
    if (!x || !x.orderable || !x.extraFor?.includes(dish.categoryId)) return "item_gone";
    const c = cid ? x.choices?.find((ch) => ch.id === cid) : undefined;
    if (x.choices?.length ? !c : cid) return "item_gone";
    if (!x.available) return "item_unavailable";
    extras.push({ key, item: x, choice: c, price: extraPrice(x, dish, variant) });
  }
  // named the way the menu lists them: vegetables, then cheese and meat, each in its own order
  extras.sort((a, b) => extraRank(a.item, a.choice) - extraRank(b.item, b.choice));
  return { choice, extras };
}
/** " + pieczarki, cebula": the toppings of a line, as the kitchen reads them */
const extrasName = (p: Picked) => (p.extras.length ? ` + ${p.extras.map((e) => e.choice?.name.pl || e.item.name.pl || e.item.name.en || "").join(", ")}` : "");
export const halfPair = <T extends string | { id: string }>(a: T, b: T): [T, T] => ((typeof a === "string" ? a : a.id) <= (typeof b === "string" ? b : b.id) ? [a, b] : [b, a]);

/* ── half-and-half pizzas ──
   Two pizzas on one base. The rule, the same in the builder and on the server: both halves in the
   same size, the price of the dearer half, the higher of the two packaging charges. */

/** Half-and-half pizzas are sold (the owner can switch them off in the panel). */
export const halvesOn = (s: Pick<OrderSettings, "delivery">) => s.delivery.halves !== false;
/** A pizza that may be one half: a real pizza with sizes that can be ordered online. */
export const canHalve = (item: MenuItem | undefined | null): item is MenuItem => !!item && item.categoryId === "pizza" && item.art?.kind === "pizza" && item.orderable && Boolean(item.variants?.length);
/** What makes two sizes the same size: their Polish label ("ø 40 cm"), whatever the ids are. */
export const sizeKey = (v: Pick<MenuVariant, "label">) => (v.label.pl ?? "").trim().toLowerCase();
/** The variant of `item` that is the same size as `like`. */
export const sameSize = (item: MenuItem, like: MenuVariant) => item.variants?.find((v) => sizeKey(v) === sizeKey(like));
/** "½ Margharita + ½ Capriciossa ø 40 cm": the Polish snapshot stored on the order. */
const halfName = (a: MenuItem, b: MenuItem, variant: MenuVariant) => `½ ${a.name.pl || a.name.en || ""} + ½ ${b.name.pl || b.name.en || ""} ${variant.label.pl ?? ""}`.trim();

/** "Prosciutto ø 40 cm", "Zbójnicki — zestaw z frytkami", "Coca-Cola 0,85 l"; with a choice "Sos czosnkowy 50 ml" */
export function lineName(item: MenuItem, variantId?: string, choice?: MenuChoice): string {
  const name = `${item.name.pl || item.name.en || ""}${choice ? ` ${choice.name.pl || choice.name.en || choice.id}` : ""}`;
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

/**
 * One basket line with today's name, price and packaging, or the reason it cannot be ordered.
 * A half-and-half needs two different pizzas that both come in the asked size; the same pizza on
 * both halves is just that pizza.
 */
function priceLine(l: LineIn, byId: Map<string, MenuItem>, halves: boolean): Omit<QuoteLine, "qty" | "note"> | "item_gone" | "item_unavailable" {
  const item = byId.get(l.itemId);
  const hasVariants = Boolean(item?.variants?.length);
  const variant = hasVariants ? item!.variants!.find((v) => v.id === l.variantId) : undefined;
  if (!item || !item.orderable || (hasVariants && !variant)) return "item_gone";

  const picked = pickedOf(l, item, variant, byId);
  if (typeof picked === "string") return picked;
  const extras = picked.extras.map((e) => e.key);
  const onTop = picked.extras.reduce((sum, e) => sum + e.price, 0);
  const opts = { ...(picked.choice ? { choice: picked.choice.id } : {}), ...(extras.length ? { extras } : {}) };

  if (!l.halfId || l.halfId === item.id) {
    if (!item.available) return "item_unavailable";
    return { key: lineKey(item.id, variant?.id, undefined, picked.choice?.id, extras), itemId: item.id, variantId: variant?.id, ...opts, name: lineName(item, variant?.id, picked.choice) + extrasName(picked), unitPrice: (variant?.price ?? item.price) + onTop, packaging: packagingOf(item, variant?.id) };
  }

  const other = byId.get(l.halfId);
  const otherVariant = variant && other ? sameSize(other, variant) : undefined;
  if (!halves || !variant || !canHalve(item) || !canHalve(other) || !otherVariant) return "item_gone";
  if (!item.available || !other.available) return "item_unavailable";
  // one order for the pair, and the size named by the first pizza's own variant
  const [a, b] = halfPair(item, other);
  const size = a === item ? variant : otherVariant;
  return {
    key: lineKey(a.id, size.id, b.id, picked.choice?.id, extras),
    itemId: a.id,
    variantId: size.id,
    halfId: b.id,
    ...opts,
    name: halfName(a, b, size) + extrasName(picked),
    unitPrice: Math.max(variant.price, otherVariant.price) + onTop,
    packaging: Math.max(packagingOf(item, variant.id), packagingOf(other, otherVariant.id)),
  };
}

/** Everything about a basket: lines with today's prices, fees, the zone, the time window, what is wrong. */
export function computeQuote(input: QuoteIn, s: OrderSettings, items: MenuItem[], at: number = Date.now(), graceMin = 0): Quote {
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines: QuoteLine[] = [];
  const gone: Quote["gone"] = [];

  for (const l of input.lines) {
    const priced = priceLine(l, byId, halvesOn(s));
    if (typeof priced === "string") {
      // a half is reported in the basket's own order (smaller id first), like a priced line
      const [itemId, halfId] = l.halfId && l.halfId !== l.itemId ? halfPair(l.itemId, l.halfId) : [l.itemId, undefined];
      gone.push({ key: lineKey(itemId, l.variantId, halfId, l.choice, l.extras), itemId, ...(halfId ? { halfId } : {}), reason: priced });
      continue;
    }
    const qty = clamp(Math.round(Number(l.qty) || 0), 1, 30);
    const existing = lines.find((x) => x.key === priced.key);
    if (existing) {
      existing.qty = Math.min(30, existing.qty + qty);
      continue;
    }
    lines.push({ ...priced, qty, note: l.note?.trim().slice(0, 140) || undefined });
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

  const tip = tipFor(input.type, input.tip);
  return { lines, gone, subtotal, packagingFee, deliveryFee, tip, total: subtotal + packagingFee + deliveryFee + tip, distanceM, zone, freeDelivery, missingToMin, missingToFree, window, problems };
}

/** 9 digits, optionally with +48 / 0048 and any spacing. */
export const phoneOk = (raw: string) => /^(?:\+?48|0048)?\d{9}$/.test(raw.replace(/[\s().-]/g, ""));
export const emailOk = (raw: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());

export const paymentIcon: Record<PaymentMethod, "cash" | "card" | "wallet"> = { cash: "cash", card_on_delivery: "card", online: "wallet" };
