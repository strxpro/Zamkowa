"use server";
/** Server actions of the drivers screen: add / edit, switch off, give a new personal link. */
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { assignDriver } from "@/lib/orders";
import type { Driver } from "@/lib/types";
import { prettyPhone, secret, uid } from "@/lib/util";

export type Result = { ok: string } | { error: string };

const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s().-]/g, ""))
  .refine((v) => /^(?:\+?48|0048)?\d{9}$/.test(v), "Telefon: 9 cyfr, np. 600 100 200.");
const form = z.object({
  id: z.string().max(80).optional(),
  name: z.string().trim().min(2, "Podaj imię kierowcy.").max(40),
  phone,
  vehicle: z.string().trim().max(40).optional(),
});

export async function saveDriver(input: { id?: string; name: string; phone: string; vehicle?: string }): Promise<Result> {
  await requireAdmin();
  const p = form.safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Sprawdź dane kierowcy." };
  const { id, name, vehicle } = p.data;
  const tel = prettyPhone(p.data.phone);
  if (id) {
    const d = await db.update("drivers", id, (x) => {
      x.name = name;
      x.phone = tel;
      x.vehicle = vehicle || undefined;
    });
    return d ? { ok: `Zapisane: ${d.name}.` } : { error: "Nie ma takiego kierowcy." };
  }
  const driver: Driver = { id: uid(), name, phone: tel, vehicle: vehicle || undefined, token: secret(), active: true };
  await db.save("drivers", driver);
  return { ok: `${name} — konto gotowe. Wyślij link do aplikacji.` };
}

export async function setDriverActive(id: string, active: boolean): Promise<Result> {
  await requireAdmin();
  const driver = await db.get("drivers", String(id));
  if (!driver) return { error: "Nie ma takiego kierowcy." };
  if (!active) {
    const orders = (await db.list("orders", { since: new Date(Date.now() - 7 * 86400_000).toISOString() })).filter((o) => o.driverId === driver.id);
    const onRoad = orders.find((o) => o.status === "on_the_way");
    if (onRoad) return { error: `${driver.name} jest w trasie z ${onRoad.code} — najpierw zakończ ten kurs.` };
    // what he has not started yet goes back to the pool for the others
    for (const o of orders.filter((x) => ["accepted", "preparing", "ready"].includes(x.status))) await assignDriver(o.id, undefined);
  }
  await db.update("drivers", driver.id, (x) => {
    x.active = active;
  });
  return { ok: active ? `${driver.name} znów może brać kursy.` : `${driver.name}: konto wyłączone, link nie działa.` };
}

/** A new secret link; the old one stops working at once (lost phone, a driver who left). */
export async function regenerateToken(id: string): Promise<Result> {
  await requireAdmin();
  const d = await db.update("drivers", String(id), (x) => {
    x.token = secret();
  });
  return d ? { ok: `${d.name} ma nowy link. Stary już nie działa.` } : { error: "Nie ma takiego kierowcy." };
}
