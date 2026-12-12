#!/usr/bin/env node
/**
 * npm run db:reset              → start over with the sample data
 * npm run db:reset -- --empty   → start over WITHOUT the sample guests
 *
 * The app keeps everything in one file, `.data/db.json` (see src/lib/db.ts), and creates it from
 * the seed (src/lib/seed) when it is missing. This script works on that file only:
 *
 *   (no flag)   Deletes `.data/db.json`. The next start of the app writes a fresh one from the
 *               seed: menu, tables, staff, settings and the demo reservations / orders / reviews /
 *               tips / mails (rows marked `demo: true`).
 *
 *   --empty     Writes the fresh seed right away and removes the demo rows from it, so the panel
 *               starts with the real menu, floor plan and settings but no sample guests. It is the
 *               same thing as panel → Ustawienia → Dane demo → "Usuń dane demo" on a new database.
 *               (Needs the project's dev dependencies or Node 22.13+, to read the TypeScript seed.)
 *
 *   --no-backup Skip the safety copy. By default the old file is first copied next to itself as
 *               `db.backup-<date>-<time>.json`, so a reset is never the end of real data.
 *
 * Not touched: `.data/uploads` (photos), `.data/kv.json` (Telegram pairing, reminders) and
 * `.data/views.json` (page-view counter). Supabase is not touched either — this is for the file store.
 *
 * STOP THE APP FIRST (Ctrl+C in the terminal with `npm run dev` / `npm start`). A running server
 * holds the data in memory and would write the old state back on its next change.
 *
 * Another file can be targeted with DB_FILE (relative to the current folder — the same variable
 * src/lib/db.ts reads), e.g. `DB_FILE=tmp/copy.json node scripts/db-reset.mjs --empty`.
 *
 * Plain Node, no packages of its own. `loadSeed`, `dbFile` and `stripDemo` are also used by db-push.mjs.
 */
import { existsSync, statSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Same rule as src/lib/db.ts: DB_FILE is relative to the current working directory. */
export const dbFile = () => (process.env.DB_FILE ? path.join(process.cwd(), process.env.DB_FILE) : path.join(process.cwd(), ".data", "db.json"));

/** Collections that hold sample rows marked `demo: true` (same list as the panel's "Usuń dane demo"). */
export const DEMO_COLLECTIONS = ["reservations", "orders", "reviews", "tips", "mails"];

/** Removes the sample rows in place; returns how many went from each collection. */
export function stripDemo(db) {
  const removed = {};
  for (const name of DEMO_COLLECTIONS) {
    const rows = Array.isArray(db[name]) ? db[name] : [];
    db[name] = rows.filter((row) => row?.demo !== true);
    removed[name] = rows.length - db[name].length;
  }
  return removed;
}

/* ───────────────────────── reading the TypeScript seed ───────────────────────── */

/** TypeScript source → plain JavaScript, with whatever this machine has: the `typescript` package or Node itself. */
async function typeStripper() {
  try {
    const ts = (await import("typescript")).default;
    return (source, file) => ts.transpileModule(source, { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  } catch {}
  const mod = await import("node:module");
  if (typeof mod.stripTypeScriptTypes === "function") {
    return (source) => mod.stripTypeScriptTypes(source, { mode: "transform" });
  }
  throw new Error("Do odczytania danych startowych potrzebny jest pakiet „typescript” (npm install) albo Node 22.13 lub nowszy.");
}

const isFile = (p) => existsSync(p) && statSync(p).isFile();
const resolveSource = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), `${base}.mjs`, `${base}.js`].find(isFile);

/**
 * The database the app would create on its first start: `seedDatabase()` from src/lib/seed.
 * The seed is TypeScript, so its files (and whatever they import) are converted into a temporary
 * folder and loaded from there; the folder is removed again before this returns.
 */
export async function loadSeed() {
  const strip = await typeStripper();
  const src = path.join(ROOT, "src");
  const out = await fs.mkdtemp(path.join(os.tmpdir(), "zamkowa-seed-"));
  const target = (file) => path.join(out, path.relative(src, file).replace(/\.(ts|tsx|js)$/, ".mjs"));
  try {
    const entry = path.join(src, "lib", "seed", "index.ts");
    const queue = [entry];
    const seen = new Set(queue);
    while (queue.length) {
      const file = queue.pop();
      let code = strip(await fs.readFile(file, "utf8"), file);
      code = code.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"'\n]+)\2/g, (whole, lead, quote, spec) => {
        if (spec === "server-only") return `${lead}${quote}data:text/javascript,${quote}`;
        const base = spec.startsWith("@/") ? path.join(src, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(file), spec) : null;
        if (!base) return whole; // a package: left as it is
        const found = resolveSource(base);
        if (!found) throw new Error(`Nie znaleziono pliku „${spec}” (import w ${path.relative(ROOT, file)}).`);
        if (!seen.has(found)) {
          seen.add(found);
          queue.push(found);
        }
        let rel = path.relative(path.dirname(target(file)), target(found)).split(path.sep).join("/");
        if (!rel.startsWith(".")) rel = `./${rel}`;
        return `${lead}${quote}${rel}${quote}`;
      });
      await fs.mkdir(path.dirname(target(file)), { recursive: true });
      await fs.writeFile(target(file), code, "utf8");
    }
    const mod = await import(pathToFileURL(target(entry)).href);
    if (typeof mod.seedDatabase !== "function") throw new Error("src/lib/seed/index.ts nie eksportuje seedDatabase().");
    return mod.seedDatabase();
  } finally {
    await fs.rm(out, { recursive: true, force: true });
  }
}

/* ───────────────────────── the command ───────────────────────── */

const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

async function main() {
  const args = new Set(process.argv.slice(2));
  const known = ["--empty", "--no-backup", "--help", "-h"];
  const unknown = [...args].filter((a) => !known.includes(a));
  if (args.has("--help") || args.has("-h") || unknown.length) {
    if (unknown.length) console.error(`Nieznana opcja: ${unknown.join(", ")}\n`);
    console.log("Użycie:\n  npm run db:reset              – od nowa, z danymi przykładowymi\n  npm run db:reset -- --empty   – od nowa, bez przykładowych gości\n  --no-backup                   – bez kopii bezpieczeństwa starego pliku");
    process.exit(unknown.length ? 1 : 0);
  }

  const file = dbFile();
  const shown = path.relative(process.cwd(), file) || file;
  const exists = existsSync(file);

  // read the seed before anything is removed: if it cannot be loaded, nothing changes
  const fresh = args.has("--empty") ? await loadSeed() : null;

  if (exists && !args.has("--no-backup")) {
    const backup = path.join(path.dirname(file), `db.backup-${stamp()}.json`);
    await fs.copyFile(file, backup);
    console.log(`Kopia bezpieczeństwa: ${path.relative(process.cwd(), backup)}`);
  }

  if (fresh) {
    const removed = stripDemo(fresh);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(fresh, null, 1), "utf8");
    await fs.rename(tmp, file);
    const gone = Object.values(removed).reduce((a, b) => a + b, 0);
    console.log(`Zapisano świeże dane startowe bez wpisów demo (pominięto: ${gone}) → ${shown}`);
    console.log(`Zostały: menu (${fresh.items?.length ?? 0} pozycji), plan sali, obsługa, karty napiwków, kierowcy i ustawienia.`);
  } else if (exists) {
    await fs.rm(file);
    console.log(`Usunięto ${shown}. Przy następnym uruchomieniu strona wgra dane startowe (z wpisami demo).`);
  } else {
    console.log(`Nie ma pliku ${shown} — nie ma czego kasować. Strona wgra dane startowe przy uruchomieniu.`);
  }
  console.log("Jeśli strona była włączona, zatrzymaj ją i uruchom ponownie — inaczej zapisze z pamięci stary stan.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`Nie udało się: ${error?.message ?? error}`);
    process.exit(1);
  });
}
