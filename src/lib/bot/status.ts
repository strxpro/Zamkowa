import "server-only";
/**
 * "Is everything plugged in?" — the checklist of /admin/connect. Reads only whether a setting is
 * present (never its value) and asks Telegram two quick questions when a bot token is set.
 */
import { aiProviders } from "../ai";
import { usingDemoPassword } from "../auth";
import { usingSupabase } from "../db";
import { mailReady, ownerEmail } from "../mail";
import { SITE_URL, abs } from "../site";
import { local } from "../util";
import { lastTick } from "./clock";
import { isDev, webhookSecret } from "./guard";
import { admins, botEnabled } from "./telegram";
import { canTranscribe } from "./transcribe";

export type Check = {
  id: string;
  title: string;
  /** ok = works · warn = works in a limited way or needs attention · off = optional, not set up */
  state: "ok" | "warn" | "off";
  /** what is the case right now, in one line */
  text: string;
  /** what to do about it, in one line (only when not ok) */
  fix?: string;
};
export type Group = { title: string; icon: "plug" | "telegram" | "sparkle" | "mail" | "clock" | "card" | "globe" | "lock"; checks: Check[] };

const AI_NAME: Record<string, string> = { anthropic: "Claude", groq: "Groq", cerebras: "Cerebras", gemini: "Gemini", openrouter: "OpenRouter", mistral: "Mistral", pollinations: "Pollinations (bez klucza)" };

/** One short question to the Bot API (the regular client waits up to 30 s — too long for a page). */
async function quick<T>(method: string): Promise<T | { error: string }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
    return j.ok && j.result ? j.result : { error: j.description ?? `HTTP ${res.status}` };
  } catch {
    return { error: "brak połączenia z Telegramem" };
  }
}

const ago = (iso: string) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return "przed chwilą";
  if (min < 60) return `${min} min temu`;
  if (min < 48 * 60) return `${Math.round(min / 60)} godz. temu`;
  return `${Math.round(min / 1440)} dni temu`;
};

export type Status = { groups: Group[]; todo: number; bot: { enabled: boolean; username?: string; admins: number; webhookOk: boolean }; webhookUrl: string; inboundUrl: string; tickUrl: string; dev: boolean };

export async function connectionStatus(): Promise<Status> {
  const dev = isDev();
  const https = /^https:\/\//.test(SITE_URL);
  const webhookUrl = abs("/api/telegram");
  const token = botEnabled();
  const ids = admins();

  const [me, hook, tick, owner] = await Promise.all([
    token ? quick<{ username?: string; first_name?: string }>("getMe") : null,
    token ? quick<{ url?: string; pending_update_count?: number; last_error_message?: string; last_error_date?: number }>("getWebhookInfo") : null,
    lastTick(),
    ownerEmail().catch(() => ""),
  ]);

  /* ── basics ── */
  const basics: Check[] = [
    usingSupabase
      ? { id: "db", title: "Baza danych", state: "ok", text: "Supabase — dane są bezpieczne między wdrożeniami." }
      : { id: "db", title: "Baza danych", state: "warn", text: "Plik .data/db.json na tym komputerze — dobre do prób.", fix: "Przed publikacją dodaj SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY, inaczej zamówienia znikną przy wdrożeniu." },
    usingDemoPassword()
      ? { id: "password", title: "Hasło do panelu", state: "warn", text: "Hasło „demo” — działa tylko lokalnie.", fix: "Ustaw ADMIN_PASSWORD (własne hasło) i ADMIN_SECRET (długi losowy ciąg)." }
      : (process.env.ADMIN_SECRET ?? "").length >= 16
        ? { id: "password", title: "Hasło do panelu", state: "ok", text: "Własne hasło i sekret sesji są ustawione." }
        : { id: "password", title: "Hasło do panelu", state: "warn", text: "Hasło jest, ale brakuje sekretu sesji.", fix: "Dodaj ADMIN_SECRET — losowy ciąg co najmniej 16 znaków." },
    https
      ? { id: "site", title: "Adres strony", state: "ok", text: SITE_URL.replace(/^https:\/\//, "") }
      : { id: "site", title: "Adres strony", state: "warn", text: `${SITE_URL} — linki w e-mailach i kody QR prowadzą na ten komputer.`, fix: "Po publikacji ustaw NEXT_PUBLIC_SITE_URL=https://twoja-domena.pl." },
  ];

  /* ── Telegram ── */
  const telegram: Check[] = [];
  let username: string | undefined;
  let webhookOk = false;
  if (!token) {
    telegram.push({ id: "tg-token", title: "Bot", state: "off", text: "Nie podłączony — powiadomienia i asystent śpią.", fix: "Napisz do @BotFather → /newbot, a token wklej jako TELEGRAM_BOT_TOKEN (instrukcja: TELEGRAM.md)." });
  } else {
    if (me && !("error" in me)) {
      username = me.username;
      telegram.push({ id: "tg-token", title: "Bot", state: "ok", text: me.username ? `@${me.username} odpowiada.` : "Bot odpowiada." });
    } else telegram.push({ id: "tg-token", title: "Bot", state: "warn", text: `Token jest, ale Telegram odpowiada: ${me && "error" in me ? me.error : "?"}.`, fix: "Sprawdź TELEGRAM_BOT_TOKEN — skopiuj go jeszcze raz od @BotFather." });

    if (hook && !("error" in hook)) {
      const failing = hook.last_error_message && hook.last_error_date && Date.now() / 1000 - hook.last_error_date < 3600;
      if (!hook.url)
        telegram.push(
          dev && !https
            ? { id: "tg-hook", title: "Odbieranie wiadomości", state: "warn", text: "Bez webhooka — lokalnie wiadomości odbiera skrypt.", fix: "Uruchom `npm run dev:all` (strona + bot) albo `npm run bot:dev` w drugim oknie." }
            : { id: "tg-hook", title: "Odbieranie wiadomości", state: "warn", text: "Webhook nie jest zarejestrowany — bot nie słyszy wiadomości.", fix: "Kliknij „Zarejestruj webhook” poniżej." },
        );
      else if (hook.url !== webhookUrl) telegram.push({ id: "tg-hook", title: "Odbieranie wiadomości", state: "warn", text: `Webhook wskazuje inny adres: ${hook.url}`, fix: "Kliknij „Zarejestruj webhook”, żeby wskazać tę stronę." });
      else if (failing) telegram.push({ id: "tg-hook", title: "Odbieranie wiadomości", state: "warn", text: `Telegram zgłasza błąd: ${hook.last_error_message}`, fix: "Kliknij „Zarejestruj webhook” ponownie; jeśli wraca — sprawdź TELEGRAM_WEBHOOK_SECRET." });
      else {
        webhookOk = true;
        telegram.push({ id: "tg-hook", title: "Odbieranie wiadomości", state: "ok", text: `Webhook działa${hook.pending_update_count ? ` · w kolejce: ${hook.pending_update_count}` : ""}.` });
      }
    } else telegram.push({ id: "tg-hook", title: "Odbieranie wiadomości", state: "warn", text: "Nie udało się sprawdzić webhooka.", fix: "Odśwież stronę za chwilę." });
  }
  telegram.push(
    ids.length
      ? { id: "tg-admins", title: "Kto może pisać do bota", state: "ok", text: `${ids.length} ${ids.length === 1 ? "osoba" : ids.length < 5 ? "osoby" : "osób"} (ID: ${ids.join(", ")}).` }
      : { id: "tg-admins", title: "Kto może pisać do bota", state: token ? "warn" : "off", text: "Nikt — bot każdemu odpowie tylko numerem rozmowy.", fix: "Napisz do bota /id i wklej numer jako ADMIN_TELEGRAM_ID (kilka osób: po przecinku)." },
  );

  /* ── AI ── */
  const providers = aiProviders();
  const real = providers.filter((p) => p !== "pollinations");
  const ai: Check[] = [
    real.length
      ? { id: "ai", title: "Rozumienie poleceń i e-maili", state: "ok", text: `Kolejka: ${providers.map((p) => AI_NAME[p] ?? p).join(" → ")}.` }
      : providers.length
        ? { id: "ai", title: "Rozumienie poleceń i e-maili", state: "warn", text: "Bez klucza: publiczny, wolny serwer (tylko lokalnie).", fix: "Dodaj GROQ_API_KEY — darmowy, console.groq.com → API Keys." }
        : { id: "ai", title: "Rozumienie poleceń i e-maili", state: "warn", text: "Brak klucza AI — asystent obsługuje tylko przyciski i komendy.", fix: "Dodaj GROQ_API_KEY — darmowy, console.groq.com → API Keys." },
    canTranscribe()
      ? { id: "voice", title: "Głosówki", state: "ok", text: process.env.GROQ_API_KEY ? "Whisper przez Groq." : "Transkrypcja przez OpenAI." }
      : { id: "voice", title: "Głosówki", state: "warn", text: "Bot nie rozumie jeszcze nagrań.", fix: "Ten sam GROQ_API_KEY włącza głosówki (albo OPENAI_API_KEY)." },
  ];

  /* ── e-mail ── */
  const from = process.env.NOTIFY_FROM;
  const mail: Check[] = [
    mailReady()
      ? { id: "mail-out", title: "Poczta wychodząca", state: from || !process.env.RESEND_API_KEY ? "ok" : "warn", text: `${process.env.RESEND_API_KEY ? "Resend" : "Własny webhook"}${from ? ` · nadawca: ${from}` : ""}.`, ...(from || !process.env.RESEND_API_KEY ? {} : { fix: "Dodaj NOTIFY_FROM, np. „Zamkowa <kontakt@twoja-domena.pl>” (domena potwierdzona w Resend)." }) }
      : { id: "mail-out", title: "Poczta wychodząca", state: "warn", text: "Nie podłączona — potwierdzenia i odpowiedzi tylko zapisują się w Poczta → Wysłane.", fix: "Dodaj RESEND_API_KEY (resend.com, darmowe 3000 e-maili / mies.) i NOTIFY_FROM." },
    process.env.MAIL_INBOUND_SECRET
      ? { id: "mail-in", title: "Poczta przychodząca", state: "ok", text: `Adres do przekazywania: ${abs("/api/mail/inbound")} (z sekretem).` }
      : { id: "mail-in", title: "Poczta przychodząca", state: dev ? "warn" : "off", text: dev ? "Lokalnie otwarta bez sekretu; po publikacji będzie zamknięta." : "Wyłączona — e-maile gości nie trafiają do panelu.", fix: "Ustaw MAIL_INBOUND_SECRET i przekieruj skrzynkę na /api/mail/inbound (trzy sposoby w TELEGRAM.md)." },
    process.env.MAIL_AUTOREPLY === "1"
      ? { id: "mail-auto", title: "Autoodpowiedzi", state: "ok", text: "Włączone: na proste pytania (godziny, adres, menu) odpisuję sam i daję znać na Telegramie." }
      : { id: "mail-auto", title: "Autoodpowiedzi", state: "off", text: "Wyłączone — każdą odpowiedź zatwierdzasz sama.", fix: "MAIL_AUTOREPLY=1 pozwala odpisywać samodzielnie na proste pytania." },
    { id: "mail-owner", title: "Twoja skrzynka", state: owner ? "ok" : "warn", text: owner ? `Powiadomienia e-mail idą na ${owner}.` : "Brak adresu właścicielki.", ...(owner ? {} : { fix: "Ustaw NOTIFY_EMAIL albo e-mail w Ustawieniach." }) },
  ];

  /* ── clock ── */
  const fresh = tick && Date.now() - Date.parse(tick.at) < 35 * 60_000;
  const clock: Check[] = [
    tick
      ? fresh
        ? { id: "clock", title: "Zegar", state: "ok", text: `Ostatnie tyknięcie: ${local(tick.at).time} (${ago(tick.at)}).` }
        : { id: "clock", title: "Zegar", state: "warn", text: `Ostatnie tyknięcie ${ago(tick.at)} — przypomnienia i raporty stoją.`, fix: "Włącz .github/workflows/clock.yml (sekrety SITE_URL i CRON_SECRET) albo inny pinger co 10 min na /api/cron/tick." }
      : { id: "clock", title: "Zegar", state: "warn", text: "Jeszcze nie tyknął — bez niego nie ma przypomnień ani raportu dnia.", fix: "Wywołuj /api/cron/tick co 10 minut: GitHub Actions (.github/workflows/clock.yml), Vercel Cron albo cron-job.org." },
    process.env.CRON_SECRET
      ? { id: "clock-secret", title: "Zabezpieczenie zegara", state: "ok", text: "CRON_SECRET jest ustawiony." }
      : { id: "clock-secret", title: "Zabezpieczenie zegara", state: "warn", text: dev ? "Lokalnie zegar jest otwarty; po publikacji bez sekretu odmówi." : "Brak CRON_SECRET — zegar odrzuca wywołania.", fix: "Ustaw CRON_SECRET (losowy ciąg) i podaj go pingerowi jako Bearer albo ?key=." },
  ];

  /* ── payments ── */
  const pay: Check[] = [
    process.env.STRIPE_SECRET_KEY
      ? { id: "stripe", title: "Płatności online", state: process.env.STRIPE_WEBHOOK_SECRET ? "ok" : "warn", text: `Stripe${process.env.STRIPE_SECRET_KEY.startsWith("sk_test") ? " (tryb testowy)" : ""}.`, ...(process.env.STRIPE_WEBHOOK_SECRET ? {} : { fix: "Dodaj STRIPE_WEBHOOK_SECRET, żeby wpłaty potwierdzały się same." }) }
      : { id: "stripe", title: "Płatności online", state: "warn", text: "Tryb demo — płatność kartą jest tylko udawana.", fix: "Dodaj STRIPE_SECRET_KEY (dashboard.stripe.com → Developers → API keys)." },
  ];

  const groups: Group[] = [
    { title: "Podstawy", icon: "lock", checks: basics },
    { title: "Telegram", icon: "telegram", checks: telegram },
    { title: "AI", icon: "sparkle", checks: ai },
    { title: "E-mail", icon: "mail", checks: mail },
    { title: "Zegar", icon: "clock", checks: clock },
    { title: "Płatności", icon: "card", checks: pay },
  ];
  return {
    groups,
    todo: groups.flatMap((g) => g.checks).filter((c) => c.state === "warn").length,
    bot: { enabled: token, username, admins: ids.length, webhookOk },
    webhookUrl,
    inboundUrl: abs("/api/mail/inbound"),
    tickUrl: abs("/api/cron/tick"),
    dev,
  };
}

/** Commands shown in Telegram's "/" menu. */
export const BOT_COMMANDS = [
  { command: "dzis", description: "Dzień w skrócie" },
  { command: "zamowienia", description: "Otwarte zamówienia" },
  { command: "rezerwacje", description: "Rezerwacje na dziś i jutro" },
  { command: "menu", description: "Menu z cenami" },
  { command: "cofnij", description: "Cofnij ostatnią zmianę" },
  { command: "pomoc", description: "Co potrafię" },
  { command: "id", description: "Numer tej rozmowy" },
];

/** Point Telegram at this site (and publish the command list). */
export async function registerWebhook(): Promise<{ ok: string } | { error: string }> {
  if (!botEnabled()) return { error: "Najpierw dodaj TELEGRAM_BOT_TOKEN." };
  const url = abs("/api/telegram");
  if (!/^https:\/\//.test(url)) return { error: "Telegram wymaga adresu https. Lokalnie uruchom `npm run dev:all` — bot odbiera wtedy wiadomości bez webhooka." };
  const { tg } = await import("./telegram");
  try {
    await tg("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
    await tg("setMyCommands", { commands: BOT_COMMANDS }).catch(() => {});
    return { ok: `Webhook zarejestrowany: ${url}` };
  } catch (e) {
    return { error: `Telegram odmówił: ${(e as Error).message}` };
  }
}
