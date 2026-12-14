/**
 * Data layer. Two interchangeable backends:
 *  - File store (default): `.data/db.json`, seeded on first run. Zero setup, ideal locally and for the demo.
 *  - Supabase (when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set): tables from `supabase/schema.sql`.
 * Every read/write in the app goes through `db`, so switching backends needs no other change.
 *
 * Every collection (lib/types.ts → Collections) is a list of JSON documents with a string `id`:
 *   db.list("orders")            → Order[]
 *   db.get("orders", id)         → Order | undefined
 *   db.save("orders", order)     → upsert by id
 *   db.update("orders", id, fn)  → read, change in place, write (one atomic step in the file store)
 *   db.remove("orders", id)
 */
import fs from "node:fs/promises";
import https from "node:https";
import os from "node:os";
import { revalidatePath } from "next/cache";
import path from "node:path";
import { collectionNames, type CollectionName, type Collections, type Database, type PageView, type Settings } from "./types";
import { seedDatabase } from "./seed";

// DB_FILE lets a read-only deployment (a Vercel preview without Supabase) ship its own snapshot
// (the ignore comments keep the bundler from packing the whole project next to every server function).
// On a serverless host the project folder cannot be written: without Supabase the file store moves to
// the instance's temp folder. That is enough to look around a preview, but the data lives only as long
// as that instance does; a real site needs Supabase (SETUP.md).
const DB_FILE = process.env.DB_FILE
  ? path.join(/*turbopackIgnore: true*/ process.cwd(), process.env.DB_FILE)
  : process.env.VERCEL
    ? path.join(os.tmpdir(), "zamkowa-data", "db.json")
    : path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "db.json");
const DATA_DIR = path.dirname(DB_FILE);

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const usingSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);
/** Vercel without Supabase: every server function keeps its own copy in its temp folder, and it is gone with the instance */
export const ephemeralStore = !usingSupabase && !process.env.DB_FILE && Boolean(process.env.VERCEL);
/** apikey for both key kinds; the legacy service_role JWT also goes as Bearer (new sb_secret_ keys must not) */
export const supabaseAuth = (key = SUPABASE_KEY ?? ""): Record<string, string> => ({ apikey: key, ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) });

/** camelCase collection → snake_case table */
export const tableOf = (name: CollectionName) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/* ---------------------------------- file store ---------------------------------- */

let cache: Database | null = null;
let cacheMtime = 0;
let writing: Promise<void> = Promise.resolve();

/** Reads the JSON store, re-reading whenever the file changed (route handlers and pages can be separate module instances). */
async function readFileDb(): Promise<Database> {
  try {
    const { mtimeMs } = await fs.stat(DB_FILE);
    if (cache && mtimeMs === cacheMtime) return cache;
    const data = JSON.parse(await fs.readFile(DB_FILE, "utf8")) as Database;
    // a collection added in a newer version of the app: start it empty instead of crashing
    for (const name of collectionNames) (data as Record<string, unknown>)[name] ??= [];
    cache = data;
    cacheMtime = mtimeMs;
  } catch {
    if (!cache) {
      cache = seedDatabase();
      await persist(cache);
    }
  }
  return cache!;
}

async function persist(data: Database) {
  cache = data;
  // Serialize writes; write to a temp file first so a crash never leaves a half-written DB.
  writing = writing.then(async () => {
    try {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const tmp = `${DB_FILE}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(data, null, 1), "utf8");
      await fs.rename(tmp, DB_FILE);
      cacheMtime = (await fs.stat(DB_FILE)).mtimeMs;
    } catch (e) {
      // read-only hosting without Supabase: keep the change in memory, never take the page down
      console.warn("[db] could not write", DB_FILE, (e as Error).message);
    }
  });
  return writing;
}

/** One read-modify-write at a time: two requests changing the same order never overwrite each other. */
let mutating: Promise<unknown> = Promise.resolve();
function mutate<T>(fn: (d: Database) => T): Promise<T> {
  const run = mutating.then(async () => {
    const data = structuredClone(await readFileDb());
    const out = fn(data);
    await persist(data);
    return out;
  });
  mutating = run.catch(() => {});
  return run;
}

/* ---------------------------------- supabase ---------------------------------- */

// Supabase is called over plain https rather than fetch(): Next treats any uncached fetch as
// "render on every visit". Writes to public content re-render the pages, so a change made in the
// panel or by the Telegram bot is live at once, with no redeploy.
function request(url: string, method: string, headers: Record<string, string>, body?: BodyInit | null) {
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    if (typeof body === "string") headers["Content-Length"] = String(Buffer.byteLength(body));
    const req = https.request(url, { method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(15000, () => req.destroy(new Error("Supabase: timeout")));
    if (typeof body === "string") req.write(body);
    req.end();
  });
}

async function sb<T>(pathname: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...supabaseAuth(),
    "Content-Type": "application/json",
    Prefer: "return=representation,resolution=merge-duplicates",
    ...(init.headers as Record<string, string> | undefined),
  };
  const res = await request(`${SUPABASE_URL}/rest/v1/${pathname}`, init.method ?? "GET", headers, init.body);
  if (res.status < 200 || res.status >= 300) throw new Error(`Supabase ${res.status}: ${res.text}`);
  return (res.text ? JSON.parse(res.text) : null) as T;
}

type Row<T> = { id: string; data: T };

/* ---------------------------------- live content ---------------------------------- */

/** Collections whose changes are visible on the public pages. */
const PUBLIC: CollectionName[] = ["categories", "items", "tables", "reviews"];

/**
 * Called after every write to public content: re-renders the cached pages and bumps the stamp that
 * open pages poll (components/site/live.tsx), so guests see a new price or a sold-out dish within
 * seconds — nothing is redeployed.
 */
async function contentChanged() {
  try {
    revalidatePath("/", "layout");
  } catch {}
  await kv.set("live:content", Date.now()).catch(() => {});
}

/** created_at of a row: the document's own timestamp, so date filters work on the server too. */
const stampOf = (doc: Record<string, unknown>) => (doc.createdAt as string) || (doc.at as string) || new Date().toISOString();

/* ---------------------------------- public API ---------------------------------- */

export const db = {
  /** Every document of a collection. `since` (ISO) limits growing collections (orders, mails, tips…) to recent rows. */
  async list<K extends CollectionName>(name: K, opts: { since?: string } = {}): Promise<Collections[K][]> {
    if (usingSupabase) {
      const filter = opts.since ? `&created_at=gte.${encodeURIComponent(opts.since)}` : "";
      return (await sb<Row<Collections[K]>[]>(`${tableOf(name)}?select=id,data${filter}&order=created_at.asc&limit=20000`)).map((r) => r.data);
    }
    const all = structuredClone((await readFileDb())[name]) as Collections[K][];
    if (!opts.since) return all;
    return all.filter((d) => stampOf(d as Record<string, unknown>) >= opts.since!);
  },

  async get<K extends CollectionName>(name: K, id: string): Promise<Collections[K] | undefined> {
    if (!id) return undefined;
    if (usingSupabase) {
      const rows = await sb<Row<Collections[K]>[]>(`${tableOf(name)}?select=id,data&id=eq.${encodeURIComponent(id)}`);
      return rows[0]?.data;
    }
    const found = ((await readFileDb())[name] as Collections[K][]).find((d) => d.id === id);
    return found ? structuredClone(found) : undefined;
  },

  /** First document matching `test` (collections are small; secrets such as tracking tokens are looked up this way). */
  async find<K extends CollectionName>(name: K, test: (doc: Collections[K]) => boolean): Promise<Collections[K] | undefined> {
    return (await this.list(name)).find(test);
  },

  async save<K extends CollectionName>(name: K, doc: Collections[K]): Promise<Collections[K]> {
    await this.saveMany(name, [doc]);
    return doc;
  },

  async saveMany<K extends CollectionName>(name: K, docs: Collections[K][]): Promise<void> {
    if (!docs.length) return;
    if (usingSupabase) {
      const now = new Date().toISOString();
      await sb(tableOf(name), {
        method: "POST",
        headers: { Prefer: "return=minimal,resolution=merge-duplicates" },
        body: JSON.stringify(docs.map((d) => ({ id: d.id, data: d, created_at: stampOf(d as Record<string, unknown>), updated_at: now }))),
      });
    } else {
      await mutate((data) => {
        const list = data[name] as Collections[K][];
        for (const doc of docs) {
          const i = list.findIndex((d) => d.id === doc.id);
          if (i === -1) list.push(doc);
          else list[i] = doc;
        }
      });
    }
    if (PUBLIC.includes(name)) await contentChanged();
  },

  /**
   * Read a document, change it in place inside `fn`, write it back. Returns the changed document
   * (undefined when the id does not exist). Use this for every status change.
   */
  async update<K extends CollectionName>(name: K, id: string, fn: (doc: Collections[K]) => void): Promise<Collections[K] | undefined> {
    if (usingSupabase) {
      const doc = await this.get(name, id);
      if (!doc) return undefined;
      fn(doc);
      await this.save(name, doc);
      return doc;
    }
    const out = await mutate((data) => {
      const doc = (data[name] as Collections[K][]).find((d) => d.id === id);
      if (!doc) return undefined;
      fn(doc);
      return structuredClone(doc);
    });
    if (out && PUBLIC.includes(name)) await contentChanged();
    return out;
  },

  async remove<K extends CollectionName>(name: K, id: string): Promise<void> {
    if (usingSupabase) {
      await sb(`${tableOf(name)}?id=eq.${encodeURIComponent(id)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    } else {
      await mutate((data) => {
        (data[name] as { id: string }[]) = (data[name] as { id: string }[]).filter((d) => d.id !== id) as never;
      });
    }
    if (PUBLIC.includes(name)) await contentChanged();
  },

  async settings(): Promise<Settings> {
    if (usingSupabase) {
      const rows = await sb<Row<Settings>[]>("settings?select=id,data&id=eq.main");
      return rows[0]?.data ?? seedDatabase().settings;
    }
    return structuredClone((await readFileDb()).settings);
  },

  async saveSettings(settings: Settings): Promise<void> {
    settings.updatedAt = new Date().toISOString();
    if (usingSupabase) {
      await sb("settings", { method: "POST", headers: { Prefer: "return=minimal,resolution=merge-duplicates" }, body: JSON.stringify({ id: "main", data: settings }) });
    } else {
      await mutate((data) => {
        data.settings = settings;
      });
    }
    await contentChanged();
  },

  /** Change the settings in place (same idea as `update`). */
  async updateSettings(fn: (s: Settings) => void): Promise<Settings> {
    const s = await this.settings();
    fn(s);
    await this.saveSettings(s);
    return s;
  },

  /** The whole database as one object (backup, `npm run db:push`, the bot's "undo" snapshots). */
  async dump(): Promise<Database> {
    if (!usingSupabase) return structuredClone(await readFileDb());
    const out = { settings: await this.settings() } as Database;
    for (const name of collectionNames) (out as Record<string, unknown>)[name] = await this.list(name);
    return out;
  },
};

/** Milliseconds stamp of the last public-content change (open pages poll it through /api/live). */
export const contentStamp = async () => (await kv.get<number>("live:content")) ?? 0;

/* ---------------------------------- uploads ---------------------------------- */

export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

const safeName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(-80);

/** Stores an uploaded file and returns its public URL. */
export async function storeUpload(file: File, folder = "misc"): Promise<string> {
  const name = `${Date.now().toString(36)}-${safeName(file.name || "file")}`;
  const key = `${safeName(folder)}/${name}`;
  const bytes = Buffer.from(await file.arrayBuffer());
  if (usingSupabase) {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/media/${key}`, {
      method: "POST",
      headers: {
        ...supabaseAuth(),
        "Content-Type": file.type || "application/octet-stream",
        "x-upsert": "true",
      },
      body: bytes,
    });
    if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
    return `${SUPABASE_URL}/storage/v1/object/public/media/${key}`;
  }
  await fs.mkdir(path.join(UPLOAD_DIR, safeName(folder)), { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, key), bytes);
  return `/uploads/${key}`;
}

/**
 * "folder/name.ext" when `url` is an address `storeUpload` returns under the current backend
 * ("/uploads/…" for the file store, the public Storage URL with Supabase); null for anything else.
 */
export function uploadKey(url: string): string | null {
  const base = usingSupabase ? `${SUPABASE_URL}/storage/v1/object/public/media/` : "/uploads/";
  if (!url.startsWith(base)) return null;
  const key = url.slice(base.length);
  return /^[a-z0-9_-][a-z0-9._-]*\/[a-z0-9_-][a-z0-9._-]*$/.test(key) ? key : null;
}

/** Deletes a file `storeUpload` stored. False when the URL is not one of ours or the file could not be removed. */
export async function removeUpload(url: string): Promise<boolean> {
  const key = uploadKey(url);
  if (!key) return false;
  try {
    if (usingSupabase) {
      const res = await fetch(`${SUPABASE_URL}/storage/v1/object/media/${key}`, { method: "DELETE", headers: supabaseAuth() });
      return res.ok;
    }
    await fs.unlink(path.join(UPLOAD_DIR, key));
    return true;
  } catch {
    return false;
  }
}

/* ---------------------------------- key/value ---------------------------------- */
// Small state that isn't content: pending bot confirmations, the last change for "undo", …
// File store: .data/kv.json · Supabase: table `kv` (see supabase/schema.sql).

const KV_FILE = path.join(DATA_DIR, "kv.json");

async function kvFile(): Promise<Record<string, { data: unknown; at: number }>> {
  try {
    return JSON.parse(await fs.readFile(KV_FILE, "utf8"));
  } catch {
    return {};
  }
}

export const kv = {
  async get<T>(key: string): Promise<T | null> {
    if (usingSupabase) {
      const rows = await sb<Row<T>[]>(`kv?select=id,data&id=eq.${encodeURIComponent(key)}`);
      return rows[0]?.data ?? null;
    }
    return ((await kvFile())[key]?.data as T) ?? null;
  },
  async set(key: string, data: unknown) {
    if (usingSupabase) {
      await sb("kv", { method: "POST", body: JSON.stringify({ id: key, data }) });
      return;
    }
    await kvMutate((all) => {
      all[key] = { data, at: Date.now() };
      // keep it small: drop entries older than 7 days (not reminders, day logs or settings-like keys)
      for (const [k, v] of Object.entries(all)) if (!KEEP.test(k) && Date.now() - v.at > 7 * 86400_000) delete all[k];
    });
  },
  /** Every entry whose key starts with `prefix` (e.g. the computer's jobs, "job:"). */
  async list<T>(prefix: string): Promise<{ id: string; data: T }[]> {
    if (usingSupabase) return sb<Row<T>[]>(`kv?select=id,data&id=like.${encodeURIComponent(prefix)}*`);
    return Object.entries(await kvFile())
      .filter(([k]) => k.startsWith(prefix))
      .map(([id, v]) => ({ id, data: v.data as T }));
  },
  async del(key: string) {
    if (usingSupabase) {
      await sb(`kv?id=eq.${encodeURIComponent(key)}`, { method: "DELETE" });
      return;
    }
    await kvMutate((all) => {
      delete all[key];
    });
  },
  /**
   * Take `key` once: true for exactly one caller, false for everyone after (or at the same moment).
   * Several clocks wake the assistant (the computer, GitHub, Vercel) — this keeps every reminder and
   * report to a single message.
   */
  async once(key: string): Promise<boolean> {
    if (usingSupabase) {
      const rows = await sb<Row<unknown>[]>("kv", {
        method: "POST",
        headers: { Prefer: "return=representation,resolution=ignore-duplicates" },
        body: JSON.stringify({ id: key, data: { at: new Date().toISOString() } }),
      });
      return rows.length > 0;
    }
    let won = false;
    await kvMutate((all) => {
      if (all[key]) return;
      all[key] = { data: { at: new Date().toISOString() }, at: Date.now() };
      won = true;
    });
    return won;
  },
  /** Delete every `prefix…` key that sorts before `before` (dated keys: "day:2026-09-01" < "day:2026-10-01"). */
  async prune(prefix: string, before: string) {
    if (usingSupabase) {
      await sb(`kv?id=like.${encodeURIComponent(prefix)}*&id=lt.${encodeURIComponent(before)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
      return;
    }
    await kvMutate((all) => {
      for (const k of Object.keys(all)) if (k.startsWith(prefix) && k < before) delete all[k];
    });
  },
};
const KEEP = /^(rem:|day:|bot:cfg|live:|cfg:)/;

/** file store: one read-modify-write at a time (parallel reminders used to overwrite each other) */
let kvWriting: Promise<void> = Promise.resolve();
function kvMutate(fn: (all: Record<string, { data: unknown; at: number }>) => void) {
  const run = kvWriting.then(async () => {
    const all = await kvFile();
    fn(all);
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${KV_FILE}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(all), "utf8");
    await fs.rename(tmp, KV_FILE);
  });
  kvWriting = run.catch(() => {});
  return run;
}

/* ---------------------------------- analytics ---------------------------------- */
// Anonymous page views. File store: .data/views.json (last 50 000) · Supabase: table `page_views`.

const VIEWS_FILE = path.join(DATA_DIR, "views.json");
let viewsWrite: Promise<void> = Promise.resolve();

export type ViewStats = {
  days: number;
  views: number;
  visitors: number;
  today: { views: number; visitors: number };
  byDay: { date: string; views: number; visitors: number }[];
  topPaths: { path: string; views: number }[];
  countries: { country: string; views: number }[];
  devices: { device: string; views: number }[];
  referrers: { host: string; views: number }[];
};

export const analytics = {
  async track(v: PageView) {
    if (usingSupabase) {
      await sb("page_views", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(v) });
      return;
    }
    viewsWrite = viewsWrite.then(async () => {
      let list: PageView[] = [];
      try {
        list = JSON.parse(await fs.readFile(VIEWS_FILE, "utf8"));
      } catch {}
      list.push(v);
      if (list.length > 50_000) list = list.slice(-50_000);
      await fs.mkdir(DATA_DIR, { recursive: true });
      const tmp = `${VIEWS_FILE}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(list), "utf8");
      await fs.rename(tmp, VIEWS_FILE);
    });
    return viewsWrite;
  },

  /** Raw views between two instants (the evening report counts a Polish day, not a UTC one). */
  async range(from: Date, to: Date): Promise<PageView[]> {
    if (usingSupabase)
      return sb<PageView[]>(`page_views?select=at,path,locale,country,device,referrer,visitor&at=gte.${from.toISOString()}&at=lt.${to.toISOString()}&order=at.asc&limit=50000`);
    try {
      const a = from.toISOString();
      const b = to.toISOString();
      return (JSON.parse(await fs.readFile(VIEWS_FILE, "utf8")) as PageView[]).filter((v) => v.at >= a && v.at < b);
    } catch {
      return [];
    }
  },

  async stats(days = 30): Promise<ViewStats> {
    const since = new Date(Date.now() - days * 86400_000);
    since.setHours(0, 0, 0, 0);
    let list: PageView[] = [];
    if (usingSupabase) {
      list = await sb<PageView[]>(`page_views?select=at,path,locale,country,device,referrer,visitor&at=gte.${since.toISOString()}&order=at.asc&limit=50000`);
    } else {
      try {
        list = (JSON.parse(await fs.readFile(VIEWS_FILE, "utf8")) as PageView[]).filter((v) => v.at >= since.toISOString());
      } catch {}
    }
    const day = (iso: string) => iso.slice(0, 10);
    const todayKey = day(new Date().toISOString());
    const byDay = new Map<string, { views: number; visitors: Set<string> }>();
    for (let i = days; i >= 0; i--) byDay.set(day(new Date(Date.now() - i * 86400_000).toISOString()), { views: 0, visitors: new Set() });
    const count = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    const paths = new Map<string, number>();
    const countries = new Map<string, number>();
    const devices = new Map<string, number>();
    const refs = new Map<string, number>();
    const all = new Set<string>();
    for (const v of list) {
      const d = byDay.get(day(v.at));
      if (d) {
        d.views++;
        d.visitors.add(v.visitor);
      }
      all.add(`${day(v.at)}:${v.visitor}`);
      count(paths, v.path.replace(/^\/[a-z]{2}(?=\/|$)/, "") || "/");
      if (v.country) count(countries, v.country);
      count(devices, v.device);
      if (v.referrer) count(refs, v.referrer);
    }
    const top = <K extends string>(m: Map<string, number>, key: K, n = 8) =>
      [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, views]) => ({ [key]: k, views }) as Record<K, string> & { views: number });
    const t = byDay.get(todayKey);
    return {
      days,
      views: list.length,
      visitors: all.size,
      today: { views: t?.views ?? 0, visitors: t?.visitors.size ?? 0 },
      byDay: [...byDay.entries()].map(([date, d]) => ({ date, views: d.views, visitors: d.visitors.size })),
      topPaths: top(paths, "path"),
      countries: top(countries, "country"),
      devices: top(devices, "device", 3),
      referrers: top(refs, "host"),
    };
  },
};
