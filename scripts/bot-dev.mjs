// The Telegram bot on your own computer, no deployment needed: asks Telegram for new messages and
// hands each one to the local site (http://localhost:3200/api/telegram), exactly as the webhook would.
//   npm run dev        (one terminal)
//   npm run bot:dev    (another)          — or both at once: npm run dev:all
// Polling switches the webhook off: after testing run `npm run bot:webhook` for the published site.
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
const PORT = Number(env.PORT) || 3200;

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
const target = `http://localhost:${PORT}/api/telegram`;
if (!token) {
  console.error("Brak TELEGRAM_BOT_TOKEN w .env.local — instrukcja krok po kroku: TELEGRAM.md");
  process.exit(1);
}
const api = telegram(token);
const secret = webhookSecret();

const me = await api("getMe").catch((e) => ({ ok: false, description: e.message }));
if (!me.ok) {
  console.error("Telegram nie przyjął tokenu:", me.description);
  process.exit(1);
}
await api("deleteWebhook", { drop_pending_updates: false });
await api("setMyCommands", { commands: COMMANDS });
if (!env.ADMIN_TELEGRAM_ID) console.log("ℹ️  Brak ADMIN_TELEGRAM_ID: napisz do bota /id, wklej numer do .env.local i uruchom stronę ponownie.");
console.log(`🤖 @${me.result.username} słucha — wiadomości trafiają do ${target} (Ctrl+C kończy)`);

let offset = 0;
let stopping = false;
process.on("SIGINT", () => {
  stopping = true;
  process.exit(0);
});

while (!stopping) {
  try {
    const r = await api("getUpdates", { offset, timeout: 30, allowed_updates: ["message", "callback_query"] });
    if (!r.ok) throw new Error(r.description ?? "getUpdates");
    for (const u of r.result ?? []) {
      offset = u.update_id + 1;
      const m = u.message;
      const what = m?.voice || m?.audio ? "🎙 głosówka" : m?.photo ? "🖼 zdjęcie" : m?.text ? `💬 ${m.text.slice(0, 60)}` : u.callback_query ? `🔘 ${u.callback_query.data}` : "update";
      console.log(new Date().toLocaleTimeString("pl-PL"), what);
      const res = await fetch(target, { method: "POST", headers: { "content-type": "application/json", ...(secret ? { "x-telegram-bot-api-secret-token": secret } : {}) }, body: JSON.stringify(u) }).catch((e) => {
        console.error("Strona nie odpowiada — czy działa `npm run dev`?", e.message);
        return null;
      });
      if (res && res.status === 401) console.error("Strona odrzuciła wiadomość (401): TELEGRAM_BOT_TOKEN / TELEGRAM_WEBHOOK_SECRET w .env.local różnią się od tych, z którymi wystartowała strona. Uruchom ją ponownie.");
    }
  } catch (e) {
    console.error("Telegram:", e.message);
    await new Promise((r) => setTimeout(r, 3000));
  }
}
