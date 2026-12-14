"use client";
/**
 * The order a guest placed in this browser, remembered so the site's main button can lead back to
 * it: "Śledź" while it is alive, "Oceń zamówienie" once it has been delivered or collected.
 *
 * One localStorage key holds the tracking token, the code, delivery or pickup and the time. It is
 * written when an order is placed (the ordering page) and when a real tracking page is opened;
 * a sample order from the seed is never remembered. While something on a page listens, the order
 * is asked for again every 15 s (only while the tab is visible) through the same endpoint the
 * tracking page polls; nothing but its state and the minutes is kept.
 *
 *   alive      → { kind: "track" }   forgotten 24 h after it was placed
 *   delivered  → { kind: "rate" }    until the guest taps it, or 24 h after the delivery
 *   cancelled, unknown token, too old → nothing, and the key is removed
 *
 * A delivery noticed here while the guest is on another page is `fresh` (for six hours) until the
 * guest has seen it: DeliveredNotice (delivered-notice.tsx) then hangs a card under the header.
 * The tracking page itself shows the arrival, so whatever it remembers is seen.
 */
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";
import type { TrackView } from "@/lib/orders";
import "./active-order.css";

const KEY = "zk_order";
const DAY = 86_400_000;
const EVERY = 15_000;
/** how long an arrival nobody has seen yet is worth a card under the header */
const FRESH = 6 * 3_600_000;

type Kind = "delivery" | "pickup";
type Saved = { token: string; code: string; type: Kind; at: number; doneAt?: number; rated?: boolean; /** the guest has seen that it arrived */ seen?: boolean };
/** the part of the tracking view this module reads */
type View = Pick<TrackView, "code" | "type" | "status" | "createdAt" | "promisedAt" | "history" | "delivery" | "demo" | "now">;

export type ActiveOrder =
  | { kind: "track"; token: string; code: string; type: Kind; /** minutes left, when the kitchen or the driver has named them */ min: number | null; /** waiting at the bar */ ready: boolean }
  | { kind: "rate"; code: string; token: string; type: Kind; /** it arrived a short while ago and the guest has not seen it yet */ fresh: boolean };

let current: ActiveOrder | null = null;
/** what the last answer said about the order being tracked */
let live: { token: string; min: number | null; ready: boolean } | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let busy = false;

function read(): Saved | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Saved> | null;
    if (!s || typeof s.token !== "string" || typeof s.code !== "string" || typeof s.at !== "number" || (s.type !== "delivery" && s.type !== "pickup")) return null;
    return { token: s.token, code: s.code, type: s.type, at: s.at, doneAt: typeof s.doneAt === "number" ? s.doneAt : undefined, rated: s.rated === true ? true : undefined, seen: s.seen === true ? true : undefined };
  } catch {
    return null;
  }
}

function write(s: Saved | null) {
  try {
    if (s) window.localStorage.setItem(KEY, JSON.stringify(s));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* private mode: the button simply stays "Zamów" */
  }
}

/** What the main button should be right now; removes a record that has run out. */
function resolve(): ActiveOrder | null {
  const s = read();
  if (!s) return null;
  const now = Date.now();
  if (s.doneAt !== undefined) {
    if (now - s.doneAt > DAY) {
      write(null);
      return null;
    }
    return s.rated ? null : { kind: "rate", code: s.code, token: s.token, type: s.type, fresh: !s.seen && now - s.doneAt < FRESH };
  }
  if (now - s.at > DAY) {
    write(null);
    return null;
  }
  const known = live && live.token === s.token ? live : null;
  return { kind: "track", token: s.token, code: s.code, type: s.type, min: known?.min ?? null, ready: known?.ready ?? false };
}

function publish() {
  const next = resolve();
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  listeners.forEach((l) => l());
}

/** The record an answer of /api/track turns into; null = nothing to remember (sample, cancelled). */
function fromView(token: string, v: View, prev: Saved | null): Saved | null {
  if (v.demo || v.status === "cancelled") return null;
  const placed = Date.parse(v.createdAt);
  const base: Saved = { token, code: v.code, type: v.type, at: Number.isFinite(placed) ? placed : (prev?.at ?? Date.now()) };
  if (v.status !== "delivered" && v.status !== "picked_up") return base;
  const entry = [...v.history].reverse().find((h) => h.status === v.status);
  const at = entry ? Date.parse(entry.at) : NaN;
  return { ...base, doneAt: Number.isFinite(at) ? at : (prev?.doneAt ?? Date.now()), rated: prev?.rated, seen: prev?.seen };
}

/** Minutes the button may show: the driver's while on the way, else the kitchen's promise. */
function minutes(token: string, v: View): NonNullable<typeof live> {
  let min: number | null = null;
  if (v.status === "on_the_way" && typeof v.delivery?.etaMin === "number") min = v.delivery.etaMin;
  else if (v.promisedAt && v.status !== "new") min = Math.ceil((Date.parse(v.promisedAt) - Date.parse(v.now)) / 60000);
  // an order for later today would read "310 min": no number then
  if (min !== null && !(min > 0 && min < 100)) min = null;
  return { token, min, ready: v.status === "ready" && v.type === "pickup" };
}

async function poll() {
  const s = read();
  // a finished order does not change any more: only the clock decides
  if (!s || s.doneAt !== undefined || busy) return publish();
  busy = true;
  try {
    const res = await fetch(`/api/track/${encodeURIComponent(s.token)}`, { cache: "no-store" });
    // the guest may have placed another order while this answer was on its way
    const same = read()?.token === s.token;
    if (res.status === 404) {
      if (same) write(null);
    } else if (res.ok && same) {
      const v = (await res.json()) as View;
      write(fromView(s.token, v, s));
      live = minutes(s.token, v);
    }
  } catch {
    /* offline: keep what we know */
  }
  busy = false;
  publish();
}

const whenVisible = () => {
  if (document.visibilityState === "visible") void poll();
};
const onStorage = (e: StorageEvent) => {
  if (e.key === null || e.key === KEY) void poll();
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    publish();
    void poll();
    timer = setInterval(whenVisible, EVERY);
    document.addEventListener("visibilitychange", whenVisible);
    window.addEventListener("pageshow", whenVisible);
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", whenVisible);
    window.removeEventListener("pageshow", whenVisible);
    window.removeEventListener("storage", onStorage);
  };
}

const snapshot = () => current;
const none = () => null;

/** null on the server and in the first client render, so both print the same button. */
export function useActiveOrder(): ActiveOrder | null {
  return useSyncExternalStore(subscribe, snapshot, none);
}

/** The ordering page calls this the moment an order is accepted. */
export function rememberOrder(order: { token: string; code: string; type: Kind }) {
  live = null;
  write({ ...order, at: Date.now() });
  publish();
}

/**
 * The tracking page calls this with what it shows. An order still on its way takes the place of
 * whatever was remembered; a finished one is kept only when it is the remembered order or nothing
 * else is, so opening an old link never pushes out the order being tracked.
 */
export function rememberTracked(token: string, view: View) {
  const prev = read();
  const mine = prev?.token === token ? prev : null;
  const found = fromView(token, view, mine);
  // this page shows the arrival itself: no card under the header for it later
  const next = found?.doneAt !== undefined ? { ...found, seen: true } : found;
  if (!next || (next.doneAt !== undefined && Date.now() - next.doneAt > DAY)) {
    if (mine) write(null);
  } else if (next.doneAt === undefined || mine || !prev) {
    write(next);
    if (next.doneAt === undefined) live = minutes(token, view);
  }
  publish();
}

/** The guest went to rate this order: the button goes back to "Zamów". */
export function markRated(code: string) {
  const s = read();
  if (s && s.code === code && s.doneAt !== undefined && !s.rated) write({ ...s, rated: true, seen: true });
  publish();
}

/** The guest opened or closed the card that said the order arrived. */
export function markSeen(code: string) {
  const s = read();
  if (s && s.code === code && s.doneAt !== undefined && !s.seen) write({ ...s, seen: true });
  publish();
}

/** Where the "track" button leads; the page opens in the language the guest is reading now. */
export const trackHref = (token: string, locale: string) => `/track/${encodeURIComponent(token)}?lang=${locale}`;

/** "12 min", or the word for an order waiting at the bar, or nothing. */
export function trackValue(order: Extract<ActiveOrder, { kind: "track" }>, texts: { min: string; ready: string }): string | null {
  if (order.ready) return texts.ready;
  return order.min === null ? null : `${order.min} ${texts.min}`;
}

/**
 * The picture of the "track" button: a car for a delivery, a bag for a pickup. The car keeps
 * pulling ahead a few pixels (active-order.css); it stands still with reduced motion and on weak
 * devices. Both places that show it are fixed bars, so it only ever runs on screen.
 */
export function OrderGlyph({ type, size = 20, className = "" }: { type: Kind; size?: number; className?: string }) {
  return (
    <span aria-hidden className={`order-glyph ${type === "delivery" ? "is-car" : ""} ${className}`}>
      <Icon name={type === "delivery" ? "car" : "bag"} size={size} />
    </span>
  );
}
