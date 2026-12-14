import "server-only";
/**
 * Numbers and lists the assistant talks about: one loader (`books`), one day's aggregates
 * (`dayStats`) and the three texts built from them — /dzis, the evening report (~21:45) and the
 * morning brief (~9:30). All Telegram HTML, all Polish.
 */
import { db } from "../db";
import { hoursOn, type DayState } from "../hours";
import { t } from "../i18n";
import { byOrder, dailyPick } from "../menu";
import { isOpenOrder, orderStatusLabel } from "../orders";
import { reservationStatusLabel } from "../reservations";
import type { Mail, MenuItem, Order, Reservation, Review, Settings, Table, Tip } from "../types";
import { addDays, clock, instant, local, longDate, money } from "../util";
import { esc } from "./telegram";

export type Books = { settings: Settings; items: MenuItem[]; tables: Table[]; orders: Order[]; reservations: Reservation[]; reviews: Review[]; tips: Tip[]; mails: Mail[] };

/** Everything the summaries need, in one go (orders of the last 3 days, mails of the last 30). */
export async function books(): Promise<Books> {
  const [settings, items, tables, orders, reservations, reviews, tips, mails] = await Promise.all([
    db.settings(),
    db.list("items"),
    db.list("tables"),
    db.list("orders", { since: new Date(Date.now() - 3 * 86400_000).toISOString() }),
    db.list("reservations"),
    db.list("reviews"),
    db.list("tips"),
    db.list("mails", { since: new Date(Date.now() - 30 * 86400_000).toISOString() }),
  ]);
  return { settings, items, tables, orders, reservations, reviews, tips, mails };
}

/* ───────────────────────── small formatters ───────────────────────── */

export const stars = (n: number) => "★".repeat(n) + "☆".repeat(Math.max(0, 5 - n));
export const tableLabels = (ids: string[], tables: Table[]) => ids.map((id) => tables.find((x) => x.id === id)?.label ?? id.replace(/^t/, "")).join(", ");
/** "sobota, 12 grudnia" + "dziś" / "jutro" when it is */
export function dayName(date: string, today = local().date): string {
  const name = longDate(date);
  return date === today ? `dziś (${name})` : date === addDays(today, 1) ? `jutro (${name})` : name;
}

export const orderLine = (o: Order) =>
  `${o.code} · ${orderStatusLabel[o.status]} · ${o.type === "delivery" ? "dostawa" : "odbiór"} · ${money(o.total)} · ${o.customer.name}${o.promisedAt && isOpenOrder(o) ? ` · na ${clock(o.promisedAt)}` : ""}`;

export const reservationLine = (r: Reservation, tables: Table[]) =>
  `${r.time} · ${r.code} · ${r.guests} os. · ${r.name}${r.tableIds.length ? ` · stolik ${tableLabels(r.tableIds, tables)}` : ""}${r.status === "confirmed" ? "" : ` · ${reservationStatusLabel[r.status]}`}${r.occasion ? ` · ${r.occasion}` : ""}`;

const hoursText = (h: DayState) => (h.closed ? "nieczynne" : `${h.open}–${h.close}`);
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const byTime = (a: Reservation, b: Reservation) => a.time.localeCompare(b.time);

/* ───────────────────────── one day in numbers ───────────────────────── */

export function dayStats(b: Books, date = local().date) {
  const made = b.orders.filter((o) => local(o.createdAt).date === date);
  const counted = made.filter((o) => o.status !== "cancelled");
  // the drivers' tips go to the drivers: they are not the restaurant's takings
  const revenue = sum(counted.map((o) => o.total - (o.tip || 0)));
  const live = (r: Reservation) => r.status !== "cancelled";
  const today = b.reservations.filter((r) => r.date === date && live(r)).sort(byTime);
  const tomorrow = b.reservations.filter((r) => r.date === addDays(date, 1) && live(r)).sort(byTime);
  const paidTips = b.tips.filter((x) => x.payment.status === "paid");
  const tipsToday = paidTips.filter((x) => local(x.createdAt).date === date);
  const reviewsToday = b.reviews.filter((r) => local(r.createdAt).date === date);
  return {
    date,
    hours: hoursOn(b.settings, date),
    orders: {
      count: counted.length,
      revenue,
      average: counted.length ? Math.round(revenue / counted.length) : 0,
      delivery: counted.filter((o) => o.type === "delivery").length,
      pickup: counted.filter((o) => o.type === "pickup").length,
      cancelled: made.length - counted.length,
      open: b.orders.filter(isOpenOrder).sort((x, y) => x.createdAt.localeCompare(y.createdAt)),
    },
    reservations: {
      today,
      tomorrow,
      guests: sum(today.filter((r) => r.status !== "no_show").map((r) => r.guests)),
      noShows: today.filter((r) => r.status === "no_show").length,
      pending: b.reservations.filter((r) => r.status === "pending" && r.date >= date).sort((x, y) => `${x.date}${x.time}`.localeCompare(`${y.date}${y.time}`)),
    },
    reviews: {
      today: reviewsToday,
      average: reviewsToday.length ? sum(reviewsToday.map((r) => r.rating)) / reviewsToday.length : 0,
      pending: b.reviews.filter((r) => r.status === "pending"),
    },
    tips: { today: sum(tipsToday.map((x) => x.amount)), count: tipsToday.length, unpaid: sum(paidTips.filter((x) => !x.payoutId).map((x) => x.amount)) },
    mails: { waiting: b.mails.filter((m) => m.direction === "in" && (m.status === "new" || m.status === "summarised")) },
    off: b.items.filter((i) => !i.available).sort(byOrder),
    pick: dailyPick(b.items, b.settings),
  };
}
export type DayStats = ReturnType<typeof dayStats>;

/** "1 prośba o rezerwację · 2 opinie · 1 e-mail" — things that wait for the owner (empty when none). */
export function waitingLine(s: DayStats): string {
  const fresh = s.orders.open.filter((o) => o.status === "new").length;
  const parts = [
    fresh ? `${fresh} ${plural(fresh, "nowe zamówienie", "nowe zamówienia", "nowych zamówień")}` : "",
    s.reservations.pending.length ? `${s.reservations.pending.length} ${plural(s.reservations.pending.length, "prośba o rezerwację", "prośby o rezerwację", "próśb o rezerwację")}` : "",
    s.reviews.pending.length ? `${s.reviews.pending.length} ${plural(s.reviews.pending.length, "opinia", "opinie", "opinii")} do decyzji` : "",
    s.mails.waiting.length ? `${s.mails.waiting.length} ${plural(s.mails.waiting.length, "e-mail", "e-maile", "e-maili")} bez odpowiedzi` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

/** Polish plural: 1 zamówienie, 2 zamówienia, 5 zamówień */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  const d = n % 10;
  const h = n % 100;
  return d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? few : many;
}

/* ───────────────────────── the three texts ───────────────────────── */

/** /dzis — where the day stands right now. */
export function todayText(b: Books): string {
  const s = dayStats(b);
  const o = s.orders;
  const waiting = waitingLine(s);
  return [
    `📊 <b>Dziś — ${esc(longDate(s.date))}</b> · ${hoursText(s.hours)}${s.hours.note ? ` (${esc(t(s.hours.note, "pl"))})` : ""}`,
    "",
    `🧾 <b>Zamówienia: ${o.count}</b>${o.count ? ` · ${money(o.revenue)} · średnio ${money(o.average)} · dostawa ${o.delivery}, odbiór ${o.pickup}` : ""}${o.cancelled ? ` · anulowane ${o.cancelled}` : ""}`,
    ...(o.open.length ? [`W toku: ${o.open.map((x) => `${esc(x.code)} (${orderStatusLabel[x.status].toLowerCase()})`).join(", ")}`] : []),
    "",
    `📅 <b>Rezerwacje dziś: ${s.reservations.today.length}</b>${s.reservations.today.length ? ` · ${s.reservations.guests} os.` : ""}`,
    ...s.reservations.today.map((r) => esc(reservationLine(r, b.tables))),
    ...(s.reservations.tomorrow.length ? [`Jutro: ${s.reservations.tomorrow.length} (${sum(s.reservations.tomorrow.map((r) => r.guests))} os.)`] : []),
    "",
    waiting ? `⏳ <b>Czeka na Ciebie:</b> ${waiting}` : "✅ Nic nie czeka na Twoją decyzję.",
    `💸 Napiwki dziś: ${money(s.tips.today)}${s.tips.unpaid ? ` · do wypłaty zespołowi: ${money(s.tips.unpaid)}` : ""}`,
    ...(s.off.length ? [`🚫 Wyłączone w menu: ${esc(s.off.map((i) => t(i.name, "pl")).join(", "))}`] : []),
    ...(b.settings.delivery.paused ? ["⏸ Dostawy są wstrzymane."] : b.settings.delivery.delayMin ? [`⏱ Dostawy: +${b.settings.delivery.delayMin} min.`] : []),
    ...(b.settings.notice.active ? [`📣 Baner: „${esc(t(b.settings.notice.text, "pl"))}”`] : []),
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** ~21:45 — how the day went and what tomorrow brings. */
export function eveningReport(b: Books, date = local().date): string {
  const s = dayStats(b, date);
  const o = s.orders;
  const r = s.reservations;
  return [
    `🌙 <b>Raport dnia — ${esc(longDate(date))}</b>`,
    "",
    `🧾 <b>Zamówienia: ${o.count}</b>${o.count ? ` · ${money(o.revenue)} · średnio ${money(o.average)}` : ""}`,
    ...(o.count || o.cancelled ? [`🛵 dostawa ${o.delivery} · 🥡 odbiór ${o.pickup}${o.cancelled ? ` · anulowane ${o.cancelled}` : ""}`] : []),
    ...(o.open.length ? [`⚠️ Jeszcze otwarte: ${o.open.map((x) => `${esc(x.code)} (${orderStatusLabel[x.status].toLowerCase()})`).join(", ")}`] : []),
    "",
    `📅 <b>Rezerwacje dziś: ${r.today.length}</b>${r.today.length ? ` · ${r.guests} os.` : ""}${r.noShows ? ` · nie przyszli: ${r.noShows}` : ""}`,
    `📅 <b>Jutro: ${r.tomorrow.length}</b>${r.tomorrow.length ? ` · ${sum(r.tomorrow.map((x) => x.guests))} os.` : ""}`,
    ...r.tomorrow.map((x) => esc(reservationLine(x, b.tables))),
    ...(r.pending.length ? [`⏳ Bez potwierdzenia: ${r.pending.map((x) => `${esc(x.code)} (${esc(dayName(x.date, date))} ${x.time})`).join(", ")}`] : []),
    "",
    `⭐ Nowe opinie: ${s.reviews.today.length}${s.reviews.today.length ? ` (średnio ${s.reviews.average.toFixed(1).replace(".", ",")})` : ""}${s.reviews.pending.length ? ` · czeka na decyzję: ${s.reviews.pending.length}` : ""}`,
    `💸 Napiwki: ${money(s.tips.today)}${s.tips.count ? ` (${s.tips.count})` : ""}${s.tips.unpaid ? ` · do wypłaty zespołowi: ${money(s.tips.unpaid)}` : ""}`,
    `📬 E-maile bez odpowiedzi: ${s.mails.waiting.length}`,
    ...(s.off.length ? ["", `🚫 Wyłączone w menu: ${esc(s.off.map((i) => t(i.name, "pl")).join(", "))} — włączyć na jutro?`] : []),
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** ~9:30 — what today looks like before the doors open. */
export function morningBrief(b: Books, date = local().date): string {
  const s = dayStats(b, date);
  const special = b.settings.specialDays.find((d) => d.date === date);
  const waiting = waitingLine(s);
  return [
    `☀️ <b>Dzień dobry! ${esc(longDate(date))}</b>`,
    `🕒 Dziś: ${hoursText(s.hours)}${special ? ` — dzień specjalny${special.note ? `: ${esc(t(special.note, "pl"))}` : ""}` : ""}`,
    "",
    `📅 <b>Rezerwacje: ${s.reservations.today.length}</b>${s.reservations.today.length ? ` · ${s.reservations.guests} os.` : " — na razie pusto"}`,
    ...s.reservations.today.map((r) => esc(reservationLine(r, b.tables))),
    "",
    s.off.length ? `🚫 Wyłączone w menu: ${esc(s.off.map((i) => t(i.name, "pl")).join(", "))}` : "✅ Całe menu jest włączone.",
    ...(s.pick ? [`⭐ Dziś polecamy: ${esc(t(s.pick.name, "pl"))}`] : []),
    ...(b.settings.delivery.paused ? ["⏸ Uwaga: dostawy są wstrzymane."] : []),
    ...(b.settings.notice.active ? [`📣 Baner na stronie: „${esc(t(b.settings.notice.text, "pl"))}”`] : []),
    ...(waiting ? ["", `⏳ <b>Czeka na Ciebie:</b> ${waiting}`] : []),
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** Start of a restaurant-local day as an ISO instant (for `db.list(…, { since })`). */
export const dayStart = (date: string) => instant(date, "00:00").toISOString();

