// The site and the Telegram bot together, in one terminal:  npm run dev:all   (Ctrl+C stops both)
// The bot starts only when TELEGRAM_BOT_TOKEN is in .env.local, once the site answers on its port.
import { spawn, spawnSync } from "node:child_process";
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

const hasBot = Boolean(env.TELEGRAM_BOT_TOKEN);
const kids = [];

function run(tag, color, args) {
  const p = spawn(process.execPath, args, { env: process.env });
  const out = (chunk) =>
    chunk
      .toString()
      .split(/\r?\n/)
      .filter(Boolean)
      .forEach((l) => console.log(`\x1b[${color}m${tag}\x1b[0m ${l}`));
  p.stdout.on("data", out);
  p.stderr.on("data", out);
  p.on("exit", (code) => console.log(`\x1b[${color}m${tag}\x1b[0m zakończone (${code})`));
  kids.push(p);
  return p;
}

run("[strona]", "36", ["node_modules/next/dist/bin/next", "dev", "-p", String(PORT)]);

if (hasBot) {
  const deadline = Date.now() + 120_000;
  const up = async () => {
    for (;;) {
      try {
        const r = await fetch(`http://localhost:${PORT}/api/telegram`, { signal: AbortSignal.timeout(3000) });
        if (r.ok) return true;
      } catch {}
      if (Date.now() > deadline) return false;
      await new Promise((r) => setTimeout(r, 1500));
    }
  };
  up().then((ok) => (ok ? run("[bot]   ", "35", ["scripts/bot-dev.mjs"]) : console.log("\x1b[35m[bot]\x1b[0m    strona nie wystartowała, bot nie ruszył")));
} else {
  console.log("\x1b[35m[bot]\x1b[0m    brak TELEGRAM_BOT_TOKEN w .env.local — sama strona. Jak podłączyć bota: TELEGRAM.md");
}

const stop = () => {
  for (const p of kids) {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { stdio: "ignore" });
    else p.kill("SIGINT");
  }
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
