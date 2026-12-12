// Connect the Telegram bot to the published site: Telegram will POST every message to
// <NEXT_PUBLIC_SITE_URL>/api/telegram (or to the address given as the first argument).
//   npm run bot:webhook                      → NEXT_PUBLIC_SITE_URL from .env.local
//   npm run bot:webhook -- https://zamkowa…  → another address
// The same thing as the "Zarejestruj webhook" button in the panel → Połączenia.
// The site must run with the same TELEGRAM_BOT_TOKEN (and TELEGRAM_WEBHOOK_SECRET, if you set one).
import crypto from "node:crypto";
import fs from "node:fs";

const read = (file) =>
  Object.fromEntries(
    (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "")
      .split(/\r?\n/)
      .map((l) => l.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^(["'])(.*)\1$/, "$2")]),
  );
const env = { ...read(".env"), ...read(".env.local"), ...process.env };

// The secret Telegram presents with every update: TELEGRAM_WEBHOOK_SECRET, or one derived from the
// bot token when it is not set — the same rule as webhookSecret() in src/lib/bot/guard.ts.
function webhookSecret() {
  const own = (env.TELEGRAM_WEBHOOK_SECRET ?? "").trim();
  if (own) return own;
  const token = (env.TELEGRAM_BOT_TOKEN ?? "").trim();
  return token ? crypto.createHash("sha256").update(`zamkowa-webhook:${token}`).digest("hex").slice(0, 48) : undefined;
}

const telegram = (token) => async (method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return r.json();
};

// The "/" menu in Telegram (same list as BOT_COMMANDS in src/lib/bot/status.ts).
const COMMANDS = [
  { command: "dzis", description: "Dzień w skrócie" },
  { command: "zamowienia", description: "Otwarte zamówienia" },
  { command: "rezerwacje", description: "Rezerwacje na dziś i jutro" },
  { command: "menu", description: "Menu z cenami" },
  { command: "cofnij", description: "Cofnij ostatnią zmianę" },
  { command: "pomoc", description: "Co potrafię" },
  { command: "id", description: "Numer tej rozmowy" },
];

const token = env.TELEGRAM_BOT_TOKEN;
const base = (process.argv[2] || env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
if (!token || !/^https:\/\//.test(base)) {
  console.error("Potrzebne: TELEGRAM_BOT_TOKEN i adres https strony (NEXT_PUBLIC_SITE_URL albo pierwszy argument). Instrukcja: TELEGRAM.md");
  process.exit(1);
}
const api = telegram(token);

const r = await api("setWebhook", { url: `${base}/api/telegram`, secret_token: webhookSecret(), allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
if (!r.ok) {
  console.error(`❌ Telegram odmówił: ${r.description}`);
  process.exit(1);
}
await api("setMyCommands", { commands: COMMANDS });
const info = await api("getWebhookInfo");
console.log(`✅ Bot podłączony do ${base}/api/telegram`);
if (info.result?.last_error_message) console.log(`⚠️  Ostatni błąd zgłoszony przez Telegram: ${info.result.last_error_message}`);
console.log("Napisz do bota /start. Jeśli milczy, zajrzyj do panelu → Połączenia.");
