"use server";
/**
 * Server actions of the orders screen. Every status change goes through lib/orders.ts — the same
 * functions the Telegram buttons, the POS and the driver app call — so guests get their e-mails
 * and the tracking page moves no matter who pressed the button.
 */
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { assignDriver, setOrderStatus } from "@/lib/orders";
import type { OrderStatus } from "@/lib/types";
import { clock } from "@/lib/util";

export type Result = { ok: string } | { error: string };

const id = z.string().min(1).max(80);
const BY = "panel";

export async function acceptOrder(orderId: string, etaMin: number): Promise<Result> {
  await requireAdmin();
  const p = z.object({ orderId: id, etaMin: z.number().int().min(5).max(240) }).safeParse({ orderId, etaMin });
  if (!p.success) return { error: "Podaj czas między 5 a 240 minut." };
  const r = await setOrderStatus(p.data.orderId, "accepted", { by: BY, etaMin: p.data.etaMin });
  if ("error" in r) return r;
  return { ok: `${r.code} przyjęte — gość widzi godzinę ${r.promisedAt ? clock(r.promisedAt) : "realizacji"}.` };
}

const steps = ["preparing", "ready", "on_the_way", "delivered", "picked_up"] as const satisfies readonly OrderStatus[];
const said: Record<(typeof steps)[number], string> = {
  preparing: "w kuchni",
  ready: "gotowe",
  on_the_way: "w drodze",
  delivered: "dostarczone",
  picked_up: "odebrane",
};

export async function moveOrder(orderId: string, status: (typeof steps)[number]): Promise<Result> {
  await requireAdmin();
  const p = z.object({ orderId: id, status: z.enum(steps) }).safeParse({ orderId, status });
  if (!p.success) return { error: "Nie znam takiego statusu." };
  const order = await db.get("orders", p.data.orderId);
  if (!order) return { error: "Nie ma takiego zamówienia." };
  if (p.data.status === "on_the_way" && order.type !== "delivery") return { error: "To zamówienie gość odbiera sam." };
  if (p.data.status === "picked_up" && order.type !== "pickup") return { error: "To zamówienie jedzie do gościa — oznacz „dostarczone”." };
  if (p.data.status === "delivered" && order.type !== "delivery") return { error: "To odbiór osobisty — oznacz „odebrane”." };
  const r = await setOrderStatus(order.id, p.data.status, { by: BY });
  if ("error" in r) return r;
  return { ok: `${r.code}: ${said[p.data.status]}.` };
}

/** Moves the promised time (guest sees it at once on the tracking page). */
export async function setOrderEta(orderId: string, etaMin: number): Promise<Result> {
  await requireAdmin();
  const p = z.object({ orderId: id, etaMin: z.number().int().min(1).max(240) }).safeParse({ orderId, etaMin });
  if (!p.success) return { error: "Podaj czas między 1 a 240 minut." };
  const order = await db.get("orders", p.data.orderId);
  if (!order) return { error: "Nie ma takiego zamówienia." };
  if (["new", "delivered", "picked_up", "cancelled"].includes(order.status)) return { error: "Czas można zmienić tylko w przyjętym zamówieniu." };
  const r = await setOrderStatus(order.id, order.status, { by: BY, etaMin: p.data.etaMin });
  if ("error" in r) return r;
  return { ok: `${r.code}: nowa godzina ${r.promisedAt ? clock(r.promisedAt) : ""}.` };
}

export async function cancelOrder(orderId: string): Promise<Result> {
  await requireAdmin();
  const p = id.safeParse(orderId);
  if (!p.success) return { error: "Nie ma takiego zamówienia." };
  const r = await setOrderStatus(p.data, "cancelled", { by: BY });
  if ("error" in r) return r;
  const refund = r.payment.method === "online" && r.payment.status === "paid" && r.payment.provider !== "demo";
  return { ok: refund ? `${r.code} anulowane. Płatność online zwróć w panelu operatora płatności.` : `${r.code} anulowane — gość dostał wiadomość.` };
}

/**
 * Hands a ready delivery to a driver: it shows up under "Moje kursy" on the driver's phone.
 * `leftNow` also marks it "w drodze" (for a driver who does not use the app); `driverId: null` takes it back.
 */
export async function giveToDriver(orderId: string, driverId: string | null, leftNow = false): Promise<Result> {
  await requireAdmin();
  const p = z.object({ orderId: id, driverId: id.nullable(), leftNow: z.boolean() }).safeParse({ orderId, driverId, leftNow });
  if (!p.success) return { error: "Wybierz kierowcę." };
  const order = await db.get("orders", p.data.orderId);
  if (!order) return { error: "Nie ma takiego zamówienia." };
  if (order.type !== "delivery") return { error: "To zamówienie gość odbiera sam." };
  if (!["accepted", "preparing", "ready"].includes(order.status)) return { error: order.status === "new" ? "Najpierw przyjmij zamówienie." : "Tego zamówienia nie da się już przekazać." };

  if (!p.data.driverId) {
    await assignDriver(order.id, undefined);
    return { ok: `${order.code} wraca do puli — weźmie je pierwszy wolny kierowca.` };
  }
  const driver = await db.get("drivers", p.data.driverId);
  if (!driver || !driver.active) return { error: "Ten kierowca jest wyłączony." };
  await assignDriver(order.id, driver.id);
  if (!p.data.leftNow) return { ok: `${order.code} → ${driver.name}. Zobaczy je w swojej aplikacji.` };

  if (order.status !== "ready") {
    const ready = await setOrderStatus(order.id, "ready", { by: BY });
    if ("error" in ready) return ready;
  }
  const r = await setOrderStatus(order.id, "on_the_way", { by: BY, driverId: driver.id });
  if ("error" in r) return r;
  return { ok: `${r.code} w drodze — wiezie ${driver.name}.` };
}

/** One tap: stop / resume taking online orders tonight (the permanent on/off lives in Ustawienia). */
export async function setOnlineOrders(on: boolean): Promise<Result> {
  await requireAdmin();
  await db.updateSettings((s) => {
    s.delivery.paused = !on;
  });
  return { ok: on ? "Przyjmujemy zamówienia online." : "Zamówienia online wstrzymane — goście widzą komunikat." };
}

/** Extra minutes added to every promise while the kitchen is busy. */
export async function setDelay(min: number): Promise<Result> {
  await requireAdmin();
  if (![0, 15, 30, 45].includes(min)) return { error: "Wybierz 0, 15, 30 albo 45 minut." };
  await db.updateSettings((s) => {
    s.delivery.delayMin = min;
  });
  return { ok: min ? `Goście widzą: dziś czekamy ok. ${min} min dłużej.` : "Bez opóźnienia — czasy jak zwykle." };
}
