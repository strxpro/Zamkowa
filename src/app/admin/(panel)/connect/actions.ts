"use server";
/** Server actions of the "Połączenia" screen. */
import { requireAdmin } from "@/lib/auth";
import { tick } from "@/lib/bot/clock";
import { registerWebhook } from "@/lib/bot/status";
import { admins, botEnabled, send } from "@/lib/bot/telegram";
import { local } from "@/lib/util";

type Result = { ok?: string; error?: string };

/** "Wyślij testową wiadomość na Telegram": one message to every admin chat. */
export async function sendTestMessage(): Promise<Result> {
  await requireAdmin();
  if (!botEnabled()) return { error: "Bot nie jest podłączony — dodaj TELEGRAM_BOT_TOKEN." };
  const ids = admins();
  if (!ids.length) return { error: "Nie wiem, do kogo pisać — napisz do bota /id i wklej numer jako ADMIN_TELEGRAM_ID." };
  const results = await Promise.allSettled(ids.map((id) => send(id, `✅ <b>Działa!</b> To testowa wiadomość z panelu Zamkowej (${local().time}).\nNapisz albo nagraj, co zmienić — /pomoc pokaże przykłady.`)));
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed.length === ids.length) {
    const why = String((failed[0].reason as Error)?.message ?? "");
    return { error: /chat not found|blocked|initiate/i.test(why) ? "Telegram nie zna jeszcze tej rozmowy — otwórz bota w Telegramie i naciśnij Start." : `Telegram odmówił: ${why.slice(0, 160)}` };
  }
  return { ok: failed.length ? `Wysłane do ${ids.length - failed.length} z ${ids.length} osób — pozostałe muszą nacisnąć Start u bota.` : "Wysłane — zajrzyj do Telegrama." };
}

/** "Zarejestruj webhook": point Telegram at this site and publish the command list. */
export async function registerBotWebhook(): Promise<Result> {
  await requireAdmin();
  return registerWebhook();
}

/** "Uruchom zegar teraz": one tick, the same as the external pinger makes. */
export async function runClockNow(): Promise<Result> {
  await requireAdmin();
  const r = await tick("panel");
  const did = [
    r.reminders && `przypomnienia dla gości: ${r.reminders}`,
    r.due.staleOrders && `zamówienia bez odpowiedzi: ${r.due.staleOrders}`,
    r.due.noShows && `spóźnione rezerwacje: ${r.due.noShows}`,
    r.tablesFreed && `zwolnione stoliki: ${r.tablesFreed}`,
    r.noticeExpired && "baner zdjęty",
    r.morning && "poranny przegląd wysłany",
    r.report && "raport dnia wysłany",
  ].filter(Boolean);
  return { ok: did.length ? `Zegar tyknął — ${did.join(", ")}.` : "Zegar tyknął — nic nie wymagało uwagi." };
}
