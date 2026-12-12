"use server";
/** Server actions of the Pulpit (quick switches, notice, today's pick) + the shared "translate" action. */
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { same, type L10n } from "@/lib/i18n";
import { aiKeyed, translatePl } from "./translate";

export type Result = { ok: string } | { error: string };

/** One tap: stop / resume taking online orders (a pause for the service, not the permanent setting). */
export async function setOrdersOnline(on: boolean): Promise<Result> {
  await requireAdmin();
  await db.updateSettings((s) => {
    s.delivery.paused = !on;
    if (on) s.delivery.enabled = true;
  });
  return { ok: on ? "Przyjmujemy zamówienia online" : "Zamówienia online wstrzymane" };
}

export async function setKitchenDelay(min: number): Promise<Result> {
  await requireAdmin();
  if (!Number.isInteger(min) || min < 0 || min > 180) return { error: "Opóźnienie musi być między 0 a 180 minut." };
  await db.updateSettings((s) => {
    s.delivery.delayMin = min;
  });
  return { ok: min ? `Kuchnia: +${min} min do każdego zamówienia` : "Kuchnia nadąża — bez opóźnienia" };
}

export async function setReservationsOnline(on: boolean): Promise<Result> {
  await requireAdmin();
  await db.updateSettings((s) => {
    s.reservations.enabled = on;
  });
  return { ok: on ? "Rezerwacje online włączone" : "Rezerwacje online wyłączone" };
}

export async function setNoticeActive(on: boolean): Promise<Result> {
  await requireAdmin();
  const s = await db.settings();
  if (on && !s.notice.text.pl?.trim()) return { error: "Najpierw wpisz treść komunikatu." };
  await db.updateSettings((x) => {
    x.notice.active = on;
  });
  return { ok: on ? "Komunikat widać na stronie" : "Komunikat ukryty" };
}

/** Text written in Polish; English and Italian are added by the AI (or stay Polish when there is none). */
export async function saveNotice(input: { text: string; tone: "info" | "warn"; active: boolean }): Promise<Result> {
  await requireAdmin();
  const text = String(input.text ?? "").trim().slice(0, 240);
  const tone = input.tone === "warn" ? "warn" : "info";
  if (input.active && !text) return { error: "Wpisz treść komunikatu albo go wyłącz." };
  const current = await db.settings();
  let l10n: L10n = current.notice.text;
  let translated = true;
  if (text !== (current.notice.text.pl ?? "")) {
    if (!text) l10n = { pl: "", en: "", it: "" };
    else if (!aiKeyed()) {
      l10n = same(text);
      translated = false;
    } else {
      const out = await translatePl({ notice: text }, 12_000);
      l10n = out.texts.notice ?? same(text);
      translated = out.translated;
    }
  }
  await db.updateSettings((s) => {
    s.notice = { ...s.notice, text: l10n, tone, active: Boolean(input.active) && Boolean(text) };
  });
  if (!text) return { ok: "Komunikat usunięty" };
  return { ok: translated ? "Komunikat zapisany we wszystkich językach" : "Komunikat zapisany (w innych językach pokażemy go po polsku)" };
}

/** `null` = back to the automatic daily rotation. */
export async function setDailyPick(itemId: string | null): Promise<Result> {
  await requireAdmin();
  if (!itemId) {
    await db.updateSettings((s) => {
      s.daily = { ...s.daily, mode: "auto", itemId: undefined };
    });
    return { ok: "Polecane danie zmienia się samo, codziennie" };
  }
  const item = await db.get("items", itemId);
  if (!item) return { error: "Nie ma już takiego dania w menu." };
  if (!item.available) return { error: "To danie jest teraz oznaczone jako niedostępne." };
  await db.updateSettings((s) => {
    s.daily = { ...s.daily, mode: "manual", itemId };
  });
  return { ok: `Dziś polecamy: ${item.name.pl}` };
}

/**
 * Polish → { pl, en, it } for the "Przetłumacz na EN / IT" buttons of the menu and the settings.
 * `translated: false` means the AI did not answer — the fields keep whatever the owner typed.
 */
export async function translateFromPolish(items: Record<string, string>): Promise<{ texts: Record<string, L10n>; translated: boolean }> {
  await requireAdmin();
  const entries = Object.entries(items ?? {})
    .filter(([, v]) => typeof v === "string")
    .slice(0, 40)
    .map(([k, v]) => [k, v.slice(0, 2000)] as const);
  return translatePl(Object.fromEntries(entries));
}
