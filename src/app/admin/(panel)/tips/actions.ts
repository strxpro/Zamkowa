"use server";
/**
 * Server actions of the tips screen: payouts (the ledger), the team and the tip cards.
 * Money logic lives in lib/tips.ts; these functions only check the input and call it.
 */
import { z } from "zod";
import { translateAll } from "@/lib/ai";
import { requireAdmin } from "@/lib/auth";
import { db, storeUpload } from "@/lib/db";
import { cleanText } from "@/lib/reviews";
import { freshCode, normCode, recordPayout, validCode } from "@/lib/tips";
import { accents, type Staff, type TipCard } from "@/lib/types";
import { money, uid } from "@/lib/util";

type Result = { ok?: string; error?: string };

const METHODS = ["blik", "account", "cash"] as const;
const AVATAR_MAX = 6 * 1024 * 1024;

/* ───────────────────────────── payouts ───────────────────────────── */

/** "Wypłacono": everything this person is owed right now has been handed over. */
export async function payOut(staffId: string, method: string, note: string): Promise<Result> {
  await requireAdmin();
  const m = METHODS.find((x) => x === method);
  if (!m) return { error: "Wybierz sposób wypłaty." };
  const r = await recordPayout(String(staffId), m, String(note ?? ""));
  if ("error" in r) return r;
  const person = await db.get("staff", r.staffId);
  return { ok: `Zapisano wypłatę ${money(r.amount)}${person ? ` · ${person.name}` : ""}.` };
}

/* ───────────────────────────── team ───────────────────────────── */

const staffSchema = z.object({
  id: z.string().max(80),
  name: z.string().min(1, "Wpisz imię.").max(40),
  rolePl: z.string().min(1, "Wpisz, czym ta osoba się zajmuje (np. Kelnerka).").max(60),
  roleEn: z.string().max(60),
  roleIt: z.string().max(60),
  accent: z.enum(accents),
  method: z.enum(METHODS),
  value: z.string().max(60),
});

/** Add or edit a person. FormData because of the optional photo (`avatar`); `removeAvatar=1` drops it. */
export async function saveStaff(form: FormData): Promise<Result> {
  await requireAdmin();
  const text = (key: string, max: number) => cleanText(form.get(key), max, true);
  const parsed = staffSchema.safeParse({
    id: String(form.get("id") ?? ""),
    name: text("name", 40),
    rolePl: text("rolePl", 60),
    roleEn: text("roleEn", 60),
    roleIt: text("roleIt", 60),
    accent: String(form.get("accent") ?? ""),
    method: String(form.get("method") ?? ""),
    value: text("value", 60),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Coś się nie zgadza w formularzu." };
  const v = parsed.data;

  let value = "";
  if (v.method === "blik") {
    value = v.value.replace(/[^\d+ ]/g, "").trim();
    if (value && value.replace(/\D/g, "").length < 9) return { error: "Numer telefonu do BLIK-a wygląda na za krótki." };
  } else if (v.method === "account") {
    value = v.value.replace(/[^\dA-Za-z ]/g, "").toUpperCase().trim();
    if (value && value.replace(/\D/g, "").length < 26) return { error: "Numer konta ma 26 cyfr — sprawdź, czy żadnej nie brakuje." };
  }

  const existing = v.id ? await db.get("staff", v.id) : undefined;
  if (v.id && !existing) return { error: "Nie ma już takiej osoby — odśwież stronę." };

  let avatar = existing?.avatar;
  const file = form.get("avatar");
  if (file instanceof File && file.size > 0) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { error: "Zdjęcie musi być plikiem JPG, PNG albo WebP." };
    if (file.size > AVATAR_MAX) return { error: "Zdjęcie jest za duże (najwyżej 6 MB)." };
    try {
      avatar = await storeUpload(file, "staff");
    } catch (e) {
      console.error("[tips] avatar upload", e);
      return { error: "Nie udało się zapisać zdjęcia. Spróbuj jeszcze raz." };
    }
  } else if (form.get("removeAvatar") === "1") {
    avatar = undefined;
  }

  const person: Staff = {
    id: existing?.id ?? uid(),
    name: v.name,
    role: { pl: v.rolePl, en: v.roleEn || v.rolePl, it: v.roleIt || v.rolePl },
    ...(avatar ? { avatar } : {}),
    accent: v.accent,
    active: existing?.active ?? true,
    payout: { method: v.method, ...(value ? { value } : {}) },
  };
  await db.save("staff", person);
  return { ok: existing ? "Zapisano." : `${person.name} jest w zespole.` };
}

export async function setStaffActive(id: string, active: boolean): Promise<Result> {
  await requireAdmin();
  const doc = await db.update("staff", String(id), (s) => {
    s.active = Boolean(active);
  });
  if (!doc) return { error: "Nie ma takiej osoby." };
  return { ok: doc.active ? `${doc.name} znów dostaje napiwki.` : `${doc.name} nie dostaje nowych napiwków. To, co już zebrane, zostaje do wypłaty.` };
}

/** Removing is only for mistakes: a person with any tip history is deactivated instead, so the ledger stays whole. */
export async function removeStaff(id: string): Promise<Result> {
  await requireAdmin();
  const [tips, payouts, cards] = await Promise.all([db.list("tips"), db.list("payouts"), db.list("tipCards")]);
  if (tips.some((t) => t.shares.some((s) => s.staffId === id)) || payouts.some((p) => p.staffId === id)) return { error: "Ta osoba ma już historię napiwków — wyłącz ją zamiast usuwać." };
  const used = cards.find((c) => c.mode !== "pool" && c.staffIds.includes(id));
  if (used) return { error: `Najpierw zdejmij tę osobę z wizytówki „${used.label}”.` };
  await db.remove("staff", String(id));
  return { ok: "Usunięto." };
}

/** "przetłumacz": the Polish role → English and Italian. Fails quietly — the owner can type them in. */
export async function translateRole(role: string): Promise<{ en?: string; it?: string; error?: string }> {
  await requireAdmin();
  const pl = cleanText(role, 60, true);
  if (!pl) return { error: "Najpierw wpisz rolę po polsku." };
  try {
    const out = await Promise.race([translateAll({ role: pl }, "pl"), new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 25_000))]);
    const en = cleanText(out.role?.en, 60, true);
    const it = cleanText(out.role?.it, 60, true);
    if (!en || !it || (en === pl && it === pl)) throw new Error("no translation");
    return { en, it };
  } catch (e) {
    console.warn("[tips] translateRole", (e as Error).message.slice(0, 160));
    return { error: "Tłumacz teraz nie odpowiada. Wpisz angielską i włoską wersję ręcznie albo spróbuj za chwilę." };
  }
}

/* ───────────────────────────── cards ───────────────────────────── */

const cardSchema = z.object({
  id: z.string().max(80),
  label: z.string().trim().min(1, "Nazwij wizytówkę, np. „Ola — sala”.").max(60),
  mode: z.enum(["person", "split", "pool"]),
  staffIds: z.array(z.string().max(80)).max(40),
  weights: z.record(z.string().max(80), z.number().min(0).max(1000)),
  design: z.enum(["ink", "cream", "wine"]),
  active: z.boolean(),
  code: z.string().max(40),
});
export type CardInput = z.infer<typeof cardSchema>;

export async function saveCard(input: CardInput): Promise<Result & { id?: string }> {
  await requireAdmin();
  const parsed = cardSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Coś się nie zgadza w formularzu." };
  const v = parsed.data;
  const [cards, staff] = await Promise.all([db.list("tipCards"), db.list("staff")]);
  const existing = v.id ? cards.find((c) => c.id === v.id) : undefined;
  if (v.id && !existing) return { error: "Nie ma już takiej wizytówki — odśwież stronę." };

  const code = normCode(v.code) || (await freshCode());
  if (!validCode(code)) return { error: "Kod w linku: 2–24 znaki, małe litery, cyfry i myślniki (np. ola albo sala-1)." };
  if (cards.some((c) => c.id !== existing?.id && normCode(c.code) === code)) return { error: `Kod „${code}” ma już inna wizytówka. Wybierz inny.` };

  const known = new Set(staff.map((s) => s.id));
  let staffIds = [...new Set(v.staffIds)].filter((id) => known.has(id));
  let weights: Record<string, number> | undefined;
  if (v.mode === "person") {
    staffIds = staffIds.slice(0, 1);
    if (!staffIds.length) return { error: "Wybierz osobę, do której trafia napiwek." };
  } else if (v.mode === "split") {
    weights = Object.fromEntries(staffIds.map((id) => [id, Math.round(v.weights[id] ?? 0)]));
    staffIds = staffIds.filter((id) => (weights?.[id] ?? 0) > 0);
    weights = Object.fromEntries(staffIds.map((id) => [id, weights?.[id] ?? 0]));
    if (staffIds.length < 2) return { error: "Podział potrzebuje co najmniej dwóch osób z udziałem większym niż zero." };
  } else {
    staffIds = [];
  }

  const card: TipCard = {
    id: existing?.id ?? uid(),
    code,
    label: cleanText(v.label, 60, true),
    mode: v.mode,
    staffIds,
    ...(weights ? { weights } : {}),
    design: v.design,
    active: v.active,
    scans: existing?.scans ?? 0,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  if (!card.label) return { error: "Nazwij wizytówkę, np. „Ola — sala”." };
  await db.save("tipCards", card);
  const moved = existing && normCode(existing.code) !== code;
  return { id: card.id, ok: moved ? "Zapisano. Link się zmienił — wydrukowane kody i naklejki NFC trzeba zrobić od nowa." : existing ? "Zapisano." : "Wizytówka gotowa — możesz ją wydrukować." };
}

export async function setCardActive(id: string, active: boolean): Promise<Result> {
  await requireAdmin();
  const doc = await db.update("tipCards", String(id), (c) => {
    c.active = Boolean(active);
  });
  if (!doc) return { error: "Nie ma takiej wizytówki." };
  return { ok: doc.active ? "Wizytówka przyjmuje napiwki." : "Wizytówka wyłączona — po zeskanowaniu gość zobaczy, że jest nieaktywna." };
}

/** A card that already collected tips is switched off instead of removed (its tips still point to it). */
export async function removeCard(id: string): Promise<Result> {
  await requireAdmin();
  if (await db.find("tips", (t) => t.cardId === id)) return { error: "Ta wizytówka ma już napiwki — wyłącz ją zamiast usuwać." };
  await db.remove("tipCards", String(id));
  return { ok: "Wizytówka usunięta." };
}

/** "Wylosuj": a short free code for the link. */
export async function suggestCode(): Promise<string> {
  await requireAdmin();
  return freshCode();
}
