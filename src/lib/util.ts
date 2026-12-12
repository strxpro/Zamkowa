/** Small helpers shared by server and client code (no Node APIs here). */
import { localeTags, type Locale } from "./i18n";

export const TZ = "Europe/Warsaw";

/** 2490 → "24,90 zł" · whole amounts lose the decimals: 2400 → "24 zł" */
export function money(grosze: number, locale: Locale = "pl"): string {
  const whole = grosze % 100 === 0;
  return new Intl.NumberFormat(localeTags[locale], { style: "currency", currency: "PLN", minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(grosze / 100);
}

export const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

/** URL-safe random secret (tracking links, driver links, manage links). */
export function secret(bytes = 18): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 56]).join("");
}

/** Short code people can read out loud: prefix + 3–4 digits. */
export const shortCode = (prefix: string, digits = 4) => `${prefix}-${String(Math.floor(Math.random() * 10 ** digits)).padStart(digits, "0")}`;

/** Restaurant-local calendar parts of an instant. */
export function local(at: Date | string | number = new Date()) {
  const d = new Date(at);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(d).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  const time = `${p.hour}:${p.minute}`;
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
  return { date, time, weekday, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** The instant of a restaurant-local "YYYY-MM-DD" + "HH:mm" (handles summer / winter time). */
export function instant(date: string, time = "00:00"): Date {
  const guess = new Date(`${date}T${time}:00Z`);
  const shown = local(guess);
  const diff = (Date.parse(`${shown.date}T${shown.time}:00Z`) - guess.getTime()) / 60000;
  return new Date(guess.getTime() - diff * 60000);
}

export const toMin = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const fromMin = (m: number) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`;

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "sobota, 14 grudnia" */
export function longDate(date: string, locale: Locale = "pl", opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }): string {
  return new Intl.DateTimeFormat(localeTags[locale], { ...opts, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

/** "14:35" of an ISO instant, restaurant time */
export const clock = (at: string | Date | number) => local(at).time;

/** Great-circle distance in metres. */
export function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** Polish phone numbers → "+48 600 700 800" (leaves anything else as typed). */
/** first two digits of Polish mobile numbers; everything else is a landline with a two-digit area code */
const MOBILE = /^(45|50|51|53|57|60|66|69|72|73|78|79|88)/;
export function prettyPhone(raw: string): string {
  const d = raw.replace(/[^\d+]/g, "");
  const m = d.match(/^(?:\+?48)?(\d{9})$/);
  if (!m) return raw.trim();
  const n = m[1];
  return MOBILE.test(n) ? `+48 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : `+48 ${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 7)} ${n.slice(7)}`;
}
export const telHref = (raw: string) => `tel:${raw.replace(/[^\d+]/g, "").replace(/^(\d{9})$/, "+48$1")}`;
