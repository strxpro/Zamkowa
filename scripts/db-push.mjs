#!/usr/bin/env node
/**
 * npm run db:push   → copy the local data into Supabase
 *
 * Reads `.data/db.json` (or the seed when there is no file yet, or with --seed) and writes it to
 * the tables created by supabase/schema.sql, in exactly the row format src/lib/db.ts uses:
 *
 *   collections  POST /rest/v1/<table>   { id, data, created_at, updated_at }   (upsert by id)
 *   settings     POST /rest/v1/settings  { id: "main", data }
 *   uploads      POST /storage/v1/object/media/<folder>/<file>                  (public bucket "media")
 *
 * Photos uploaded in the panel live in `.data/uploads`; they are copied to the bucket and their
 * addresses in the data ("/uploads/dishes/x.jpg") are rewritten to the public bucket address.
 *
 * Needs two variables (package.json runs this with --env-file=.env.local):
 *   SUPABASE_URL                 https://<project>.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY    the secret service key — never the "anon" key, never commit it
 *
 * Options:
 *   --dry-run      show what would be sent, send nothing
 *   --seed         push the fresh seed instead of the local file
 *   --replace      also delete rows in Supabase that are not in the local data (exact mirror);
 *                  without it rows are only added / overwritten, nothing is deleted
 *   --no-uploads   do not copy the photos (their addresses in the data stay local: "/uploads/…")
 *
 * Not copied: `.data/kv.json` (Telegram pairing, reminders — pair the bot again after the move)
 * and `.data/views.json` (page-view counter starts again).
 *
 * Safe to run again: every write is an upsert. Plain Node 18+, no packages of its own
 * (the seed loader is shared with db-reset.mjs).
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { dbFile, loadSeed } from "./db-reset.mjs";

const BASE = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

/** apikey for both key kinds; the legacy service_role JWT also goes as Bearer (same as src/lib/db.ts). */
const auth = () => ({ apikey: KEY, ...(KEY.startsWith("eyJ") ? { Authorization: `Bearer ${KEY}` } : {}) });
/** camelCase collection → snake_case table (same as tableOf in src/lib/db.ts) */
const tableOf = (name) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
/** created_at of a row: the document's own timestamp (same as stampOf in src/lib/db.ts) */
const stampOf = (doc, now) => doc.createdAt || doc.at || now;

const fail = (message) => {
  throw new Error(message);
};

async function call(url, init, what) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    fail(`${what}: brak połączenia z Supabase (${error?.cause?.code ?? error?.message ?? "błąd sieci"}). Sprawdź SUPABASE_URL i internet.`);
  }
  if (res.ok) return res;
  const text = (await res.text().catch(() => "")).slice(0, 300);
  if (res.status === 401 || res.status === 403) fail(`${what}: Supabase odrzucił klucz (${res.status}). W SUPABASE_SERVICE_ROLE_KEY musi być klucz „service_role” / „secret”, nie „anon”.`);
  if (res.status === 404 || /PGRST205|does not exist|Bucket not found/i.test(text)) fail(`${what}: w Supabase brakuje tabeli albo magazynu plików (${res.status}). Uruchom najpierw supabase/schema.sql w SQL Editor.`);
  fail(`${what}: Supabase odpowiedział ${res.status}. ${text}`);
}

const rest = (pathname, init, what) => call(`${BASE}/rest/v1/${pathname}`, { ...init, headers: { ...auth(), "Content-Type": "application/json", ...init.headers } }, what);

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/* ───────────────────────── uploads ───────────────────────── */

const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif" };

async function listFiles(dir, prefix = "") {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (entry.name.startsWith(".")) continue;
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), key)));
    else if (entry.isFile()) out.push(key);
  }
  return out;
}

/** Every "/uploads/<key>" string in the data → the public address of the same file in the bucket. */
function rewriteUploads(node, keys) {
  if (typeof node === "string") {
    if (!node.startsWith("/uploads/")) return node;
    const key = node.slice("/uploads/".length);
    return keys.has(key) ? `${BASE}/storage/v1/object/public/media/${key}` : node;
  }
  if (Array.isArray(node)) return node.map((item) => rewriteUploads(item, keys));
  if (node && typeof node === "object") return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, rewriteUploads(v, keys)]));
  return node;
}

/* ───────────────────────── the command ───────────────────────── */

async function main() {
  const args = new Set(process.argv.slice(2));
  const known = ["--dry-run", "--seed", "--replace", "--no-uploads", "--help", "-h"];
  const unknown = [...args].filter((a) => !known.includes(a));
  if (args.has("--help") || args.has("-h") || unknown.length) {
    if (unknown.length) console.error(`Nieznana opcja: ${unknown.join(", ")}\n`);
    console.log("Użycie: npm run db:push [-- --dry-run] [--seed] [--replace] [--no-uploads]\n  --dry-run     tylko pokaż, co zostałoby wysłane\n  --seed        wyślij świeże dane startowe zamiast lokalnego pliku\n  --replace     usuń z Supabase wiersze, których nie ma lokalnie\n  --no-uploads  nie kopiuj zdjęć (adresy zdjęć zostają lokalne)");
    process.exit(unknown.length ? 1 : 0);
  }
  const dry = args.has("--dry-run");

  if (!dry && (!BASE || !KEY)) fail("Brakuje SUPABASE_URL albo SUPABASE_SERVICE_ROLE_KEY. Wpisz je do .env.local (wzór: supabase/schema.sql, krok 3).");
  if (BASE && !/^https?:\/\/[^/\s]+$/.test(BASE)) fail("SUPABASE_URL powinien wyglądać tak: https://twoj-projekt.supabase.co");

  /* what to send */
  const file = dbFile();
  const fromSeed = args.has("--seed") || !existsSync(file);
  let data;
  if (fromSeed) {
    data = await loadSeed();
    console.log(args.has("--seed") ? "Źródło: świeże dane startowe (src/lib/seed)." : `Nie ma pliku ${path.relative(process.cwd(), file)} — wysyłam dane startowe (src/lib/seed).`);
  } else {
    data = JSON.parse(await fs.readFile(file, "utf8"));
    console.log(`Źródło: ${path.relative(process.cwd(), file)}`);
  }
  if (!data || typeof data !== "object" || !data.settings) fail("Plik z danymi nie wygląda jak baza Zamkowej (brak ustawień).");
  const names = Object.keys(data).filter((name) => name !== "settings" && Array.isArray(data[name]));
  console.log(`Cel: ${BASE ? new URL(BASE).host : "(nie ustawiono SUPABASE_URL)"}${dry ? " — PRÓBA, nic nie wysyłam" : ""}\n`);

  /* photos first, so the rows already carry the new addresses */
  const uploadsDir = path.join(path.dirname(file), "uploads");
  const keys = args.has("--no-uploads") || fromSeed ? [] : await listFiles(uploadsDir);
  let sent = 0;
  for (const key of keys) {
    if (!dry) {
      const body = await fs.readFile(path.join(uploadsDir, ...key.split("/")));
      await call(
        `${BASE}/storage/v1/object/media/${key.split("/").map(encodeURIComponent).join("/")}`,
        { method: "POST", headers: { ...auth(), "Content-Type": MIME[path.extname(key).toLowerCase()] ?? "application/octet-stream", "x-upsert": "true" }, body },
        `Zdjęcie ${key}`,
      );
    }
    sent++;
  }
  if (keys.length) {
    data = rewriteUploads(data, new Set(keys));
    console.log(`${"zdjęcia".padEnd(14)} ${String(sent).padStart(5)}  → magazyn „media”`);
  }

  /* collections */
  const now = new Date().toISOString();
  for (const name of names) {
    const table = tableOf(name);
    const docs = data[name].filter((doc) => doc && typeof doc.id === "string" && doc.id);
    const skipped = data[name].length - docs.length;
    const rows = docs.map((doc) => ({ id: doc.id, data: doc, created_at: stampOf(doc, now), updated_at: now }));
    let deleted = 0;
    if (!dry) {
      for (const part of chunks(rows, 500)) await rest(table, { method: "POST", headers: { Prefer: "return=minimal,resolution=merge-duplicates" }, body: JSON.stringify(part) }, `Tabela ${table}`);
      if (args.has("--replace")) {
        const remote = await (await rest(`${table}?select=id&limit=100000`, { method: "GET", headers: {} }, `Tabela ${table}`)).json();
        const local = new Set(docs.map((doc) => doc.id));
        const extra = remote.map((row) => row.id).filter((id) => !local.has(id));
        for (const part of chunks(extra, 80)) {
          const list = part.map((id) => `"${String(id).replace(/[\\"]/g, "\\$&")}"`).join(",");
          await rest(`${table}?id=in.(${encodeURIComponent(list)})`, { method: "DELETE", headers: { Prefer: "return=minimal" } }, `Tabela ${table}`);
        }
        deleted = extra.length;
      }
    }
    console.log(`${name.padEnd(14)} ${String(rows.length).padStart(5)}  → ${table}${deleted ? ` (usunięto nadmiarowe: ${deleted})` : ""}${skipped ? ` (pominięto bez id: ${skipped})` : ""}`);
  }

  /* settings */
  if (!dry) await rest("settings", { method: "POST", headers: { Prefer: "return=minimal,resolution=merge-duplicates" }, body: JSON.stringify({ id: "main", data: data.settings }) }, "Ustawienia");
  console.log(`${"ustawienia".padEnd(14)} ${String(1).padStart(5)}  → settings`);

  console.log(dry ? "\nPróba zakończona — nic nie zostało wysłane." : "\nGotowe. Ustaw SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY na serwerze i uruchom stronę ponownie.");
}

main().catch((error) => {
  console.error(`Nie udało się: ${error?.message ?? error}`);
  process.exit(1);
});
