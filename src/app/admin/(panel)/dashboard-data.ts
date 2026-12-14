import "server-only";
import { analytics, db } from "@/lib/db";
import { openState } from "@/lib/hours";
import { byOrder, dailyPick, upcomingPicks } from "@/lib/menu";
import { orderStatusLabel } from "@/lib/orders";
import type { MenuItem } from "@/lib/types";
import { addDays, instant, local, money } from "@/lib/util";
import type { DashboardData, DishLite, TimelineEntry } from "./dashboard-types";
import { aiKeyed } from "./translate";

const DAY = 86400_000;

export const dishLite = (i: MenuItem): DishLite => ({ id: i.id, name: i.name.pl || i.name.en || "", price: i.price, from: (i.variants?.length ?? 0) > 1, image: i.image, categoryId: i.categoryId, featured: Boolean(i.featured) });

const cut = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);
const sender = (from: string) => from.replace(/<[^>]*>/, "").replace(/"/g, "").trim() || from;

/**
 * Everything the Pulpit shows, as one plain object. `full` also looks through old rows when it
 * checks for sample data (page load); the 15-second poll only reads the recent ones.
 */
export async function loadDashboard({ full = false }: { full?: boolean } = {}): Promise<DashboardData> {
  const now = new Date();
  const here = local(now);
  const today = here.date;
  const windowStart = instant(addDays(today, -14)).toISOString();
  const since = full ? undefined : windowStart;

  const [settings, items, ordersAll, reservations, reviews, tipsAll, mailsAll, cards, views] = await Promise.all([
    db.settings(),
    db.list("items"),
    db.list("orders", { since }),
    db.list("reservations"),
    db.list("reviews"),
    db.list("tips", { since }),
    db.list("mails", { since }),
    db.list("tipCards"),
    analytics.stats(13).catch(() => null),
  ]);
  const orders = ordersAll.filter((o) => o.createdAt >= windowStart);
  const tips = tipsAll.filter((t) => t.createdAt >= windowStart && t.payment.status === "paid");
  const mails = mailsAll.filter((m) => m.at >= windowStart && m.direction === "in");

  /* open / closed */
  const state = openState(settings, now);
  const open: DashboardData["open"] = {
    open: state.open,
    hours: state.today.closed ? null : `${state.today.open}–${state.today.close}`,
    until: state.until,
    closesInMin: state.closesInMin,
    nextOpen: state.nextOpen,
    note: state.today.note?.pl,
  };

  /* now */
  const todays = reservations.filter((r) => r.date === today && r.status !== "cancelled" && r.status !== "no_show");
  const counts: DashboardData["counts"] = {
    newOrders: orders.filter((o) => o.status === "new" && !(o.payment.method === "online" && o.payment.status === "unpaid")).length,
    activeOrders: orders.filter((o) => ["accepted", "preparing", "ready", "on_the_way"].includes(o.status)).length,
    reservationsToday: todays.length,
    guestsToday: todays.reduce((s, r) => s + r.guests, 0),
    reservationsPending: reservations.filter((r) => r.status === "pending" && r.date >= today).length,
    reviewsPending: reviews.filter((r) => r.status === "pending").length,
    mailsUnread: mails.filter((m) => m.status === "new" || m.status === "summarised").length,
  };

  /* today's pick + what the rotation serves next */
  const pick = dailyPick(items, settings, now);
  const auto = { daily: { mode: "auto" as const } };
  const rotation = new Set(upcomingPicks(items, settings, 8).map((i) => i.id));
  const upcoming: DashboardData["daily"]["upcoming"] = [];
  for (let i = 1; i <= 5; i++) {
    const dish = dailyPick(items, auto, now.getTime() + i * DAY);
    if (dish && rotation.has(dish.id)) upcoming.push({ date: addDays(today, i), dish: dishLite(dish) });
  }

  /* numbers: today against the same weekday last week, and 14 days for the sparkline */
  const perDay = new Map<string, { orders: number; revenue: number }>();
  for (const o of orders) {
    if (o.status === "cancelled") continue;
    const date = local(o.createdAt).date;
    const d = perDay.get(date) ?? { orders: 0, revenue: 0 };
    d.orders++;
    d.revenue += o.total;
    perDay.set(date, d);
  }
  const viewsByDay = new Map((views?.byDay ?? []).map((d) => [d.date, d.views]));
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(today, i - 13);
    return { date, orders: perDay.get(date)?.orders ?? 0, revenue: perDay.get(date)?.revenue ?? 0, views: viewsByDay.get(date) ?? 0 };
  });
  const lastWeek = perDay.get(addDays(today, -7));
  const tipsToday = tips.filter((t) => local(t.createdAt).date === today);
  const numbers: DashboardData["numbers"] = {
    orders: perDay.get(today)?.orders ?? 0,
    revenue: perDay.get(today)?.revenue ?? 0,
    ordersLastWeek: lastWeek?.orders ?? 0,
    revenueLastWeek: lastWeek?.revenue ?? 0,
    days,
    tips: tipsToday.reduce((s, t) => s + t.amount, 0),
    tipsCount: tipsToday.length,
    views: views?.today.views ?? 0,
    visitors: views?.today.visitors ?? 0,
  };

  /* what is going on: the newest events of every kind, merged */
  const cardLabel = new Map(cards.map((c) => [c.id, c.label]));
  const timeline: TimelineEntry[] = [
    ...orders.map((o) => ({
      id: `o-${o.id}`,
      kind: "order" as const,
      at: o.createdAt,
      title: `Zamówienie ${o.code}`,
      text: `${money(o.total)} · ${o.customer.name} · ${o.type === "delivery" ? "dostawa" : "odbiór"} · ${orderStatusLabel[o.status].toLowerCase()}`,
      href: "/admin/orders",
      demo: Boolean(o.demo),
    })),
    ...reservations.filter((r) => r.createdAt >= windowStart).map((r) => ({
      id: `r-${r.id}`,
      kind: "reservation" as const,
      at: r.createdAt,
      title: `Rezerwacja: ${r.name}`,
      text: `${r.guests} os. · ${r.date === today ? "dziś" : r.date === addDays(today, 1) ? "jutro" : r.date.slice(8, 10) + "." + r.date.slice(5, 7)} o ${r.time}${r.status === "pending" ? " · czeka na potwierdzenie" : r.status === "cancelled" ? " · odwołana" : ""}`,
      href: "/admin/reservations",
      demo: Boolean(r.demo),
    })),
    ...reviews.filter((r) => r.createdAt >= windowStart).map((r) => ({
      id: `v-${r.id}`,
      kind: "review" as const,
      at: r.createdAt,
      title: `Opinia ${r.rating}/5 — ${r.name}`,
      text: `${r.status === "pending" ? "Czeka na Twoją decyzję · " : ""}${cut(r.text, 90)}`,
      href: "/admin/reviews",
      demo: Boolean(r.demo),
    })),
    ...tips.map((t) => ({
      id: `t-${t.id}`,
      kind: "tip" as const,
      at: t.createdAt,
      title: `Napiwek ${money(t.amount)}`,
      text: t.message ? cut(t.message, 90) : t.orderId ? (t.driverId ? "dla kierowcy, ze śledzenia zamówienia" : "dla zespołu, ze śledzenia zamówienia") : (cardLabel.get(t.cardId) ?? "z wizytówki napiwkowej"),
      href: "/admin/tips",
      demo: Boolean(t.demo),
    })),
    ...mails.map((m) => ({
      id: `m-${m.id}`,
      kind: "mail" as const,
      at: m.at,
      title: cut(m.subject || "(bez tematu)", 70),
      text: `${sender(m.from)}${m.summary ? ` · ${cut(m.summary, 90)}` : ""}`,
      href: "/admin/mail",
      demo: Boolean(m.demo),
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 12);

  return {
    now: now.toISOString(),
    today,
    hour: Math.floor(here.minutes / 60),
    open,
    counts,
    switches: {
      ordersOnline: settings.delivery.enabled && !settings.delivery.paused,
      delayMin: settings.delivery.delayMin,
      reservationsOnline: settings.reservations.enabled,
      notice: { active: settings.notice.active, text: settings.notice.text.pl ?? "", tone: settings.notice.tone },
    },
    daily: { mode: settings.daily.mode === "manual" && pick?.id === settings.daily.itemId ? "manual" : "auto", pick: pick ? dishLite(pick) : null, upcoming },
    numbers,
    timeline,
    screenToken: settings.integrations.screenToken,
    hasDemo: [ordersAll, reservations, reviews, tipsAll, mailsAll].some((list) => list.some((row) => (row as { demo?: boolean }).demo)),
    aiKeyed: aiKeyed(),
  };
}

/** Dishes the owner can pick as today's recommendation (available ones, menu order). */
export async function pickableDishes(): Promise<{ dishes: DishLite[]; categories: { id: string; name: string }[] }> {
  const [items, categories] = await Promise.all([db.list("items"), db.list("categories")]);
  const cats = categories.sort(byOrder);
  const rank = new Map(cats.map((c, i) => [c.id, i]));
  return {
    dishes: items
      .filter((i) => i.available)
      .sort((a, b) => (rank.get(a.categoryId) ?? 99) - (rank.get(b.categoryId) ?? 99) || byOrder(a, b))
      .map(dishLite),
    categories: cats.map((c) => ({ id: c.id, name: c.name.pl || c.slug })),
  };
}
