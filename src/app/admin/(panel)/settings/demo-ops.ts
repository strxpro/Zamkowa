import "server-only";
/**
 * Sample data housekeeping (Ustawienia → Dane demo). Kept apart from the server actions so the
 * same functions can be run against a copy of the database (DB_FILE=…) without a session.
 */
import { db } from "@/lib/db";
import { seedDatabase } from "@/lib/seed";
import { collectionNames, type CollectionName, type Collections } from "@/lib/types";

/** Collections that hold sample rows marked `demo: true` (guests' data, not the restaurant's own). */
export const demoCollections = ["reservations", "orders", "reviews", "tips", "mails"] as const satisfies readonly CollectionName[];
export type DemoCollection = (typeof demoCollections)[number];
export type DemoCounts = Record<DemoCollection, number>;

const isDemo = (doc: unknown) => (doc as { demo?: boolean }).demo === true;

/** How many sample rows are still in the database, per collection. */
export async function demoCounts(): Promise<DemoCounts> {
  const out = {} as DemoCounts;
  for (const name of demoCollections) out[name] = (await db.list(name)).filter(isDemo).length;
  return out;
}

/**
 * Deletes every row marked `demo: true` from reservations, orders, reviews, tips and mails.
 * Staff, tip cards, drivers, tables and the menu are the restaurant's own setup and stay.
 */
export async function removeDemoRows(): Promise<DemoCounts> {
  const removed = {} as DemoCounts;
  for (const name of demoCollections) {
    const rows = (await db.list(name)).filter(isDemo);
    for (const row of rows) await db.remove(name, row.id);
    removed[name] = rows.length;
  }
  return removed;
}

/**
 * Puts the database back to the state of the very first start: every collection is replaced by
 * the seed and the settings are re-seeded. The keys of connected devices (staff screen link, POS)
 * are kept, otherwise a tablet on the wall or the till would silently lose its connection.
 */
export async function restoreSeed(): Promise<void> {
  const seed = seedDatabase();
  const current = await db.settings();
  for (const name of collectionNames) await replaceCollection(name, seed[name]);
  await db.saveSettings({ ...seed.settings, integrations: current.integrations });
}

async function replaceCollection<K extends CollectionName>(name: K, docs: Collections[K][]) {
  const keep = new Set(docs.map((d) => d.id));
  for (const row of await db.list(name)) if (!keep.has(row.id)) await db.remove(name, row.id);
  await db.saveMany(name, docs);
}
