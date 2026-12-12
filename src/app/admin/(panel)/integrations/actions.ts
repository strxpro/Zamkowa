"use server";
/** Server actions of "Integracje": the staff-screen link, the till (POS) connection, pending events. */
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { applyPosEvent, posTest, rejectPosEvent } from "@/lib/pos";
import { secret } from "@/lib/util";

type Result = { ok?: string; error?: string };

/** A new secret for /screen/<token>: the old link (and every tablet using it) stops working at once. */
export async function newScreenToken(): Promise<Result> {
  await requireAdmin();
  await db.updateSettings((s) => {
    s.integrations.screenToken = secret(15);
  });
  return { ok: "Nowy link gotowy. Stary przestał działać." };
}

const Pos = z.object({
  enabled: z.boolean(),
  provider: z.string().trim().max(60),
  webhookUrl: z
    .string()
    .trim()
    .max(400)
    .refine((v) => v === "" || /^https?:\/\/[^\s/]+\.[^\s]+|^https?:\/\/localhost(:\d+)?(\/|$)|^https?:\/\/\d+\.\d+\.\d+\.\d+(:\d+)?(\/|$)/i.test(v), "url"),
  requireConfirm: z.boolean(),
  confirmOutgoing: z.boolean(),
});

export async function savePos(input: z.input<typeof Pos>): Promise<Result> {
  await requireAdmin();
  const p = Pos.safeParse(input);
  if (!p.success) return { error: "Adres webhooka musi zaczynać się od https:// (albo http:// w sieci lokalnej)." };
  await db.updateSettings((s) => {
    const pos = s.integrations.pos;
    Object.assign(pos, p.data);
    // switching on for the first time: make sure there is something to authenticate with
    if (pos.enabled && !pos.apiKey) pos.apiKey = `zk_${secret(21)}`;
    if (pos.enabled && !pos.secret) pos.secret = secret(24);
  });
  return { ok: p.data.enabled ? "Zapisane. Kasa może się łączyć." : "Zapisane. Integracja z kasą jest wyłączona." };
}

export async function newPosKey(): Promise<Result> {
  await requireAdmin();
  await db.updateSettings((s) => {
    s.integrations.pos.apiKey = `zk_${secret(21)}`;
  });
  return { ok: "Nowy klucz API. Wpisz go w kasie — stary już nie działa." };
}

export async function newPosSecret(): Promise<Result> {
  await requireAdmin();
  await db.updateSettings((s) => {
    s.integrations.pos.secret = secret(24);
  });
  return { ok: "Nowy sekret podpisu. Wpisz go w kasie." };
}

export async function sendTest(): Promise<Result> {
  await requireAdmin();
  return posTest();
}

export async function approveEvent(id: string): Promise<Result> {
  await requireAdmin();
  return applyPosEvent(String(id));
}

export async function refuseEvent(id: string): Promise<Result> {
  await requireAdmin();
  return rejectPosEvent(String(id));
}
