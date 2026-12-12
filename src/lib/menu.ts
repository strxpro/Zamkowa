/** Menu helpers — pure, usable on the server and in the browser. */
import type { MenuCategory, MenuItem, Settings } from "./types";
import { local } from "./util";

export const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;

export function grouped(categories: MenuCategory[], items: MenuItem[]) {
  return categories
    .filter((c) => !c.hidden)
    .sort(byOrder)
    .map((category) => ({ category, items: items.filter((i) => i.categoryId === category.id).sort(byOrder) }))
    .filter((g) => g.items.length);
}

/** Day number since 1970 in restaurant time: the same for every visitor on the same calendar day. */
const dayNumber = (at: Date | number = Date.now()) => Math.floor(Date.parse(`${local(at).date}T00:00:00Z`) / 86400000);

/**
 * "Dziś polecamy": the owner's manual choice, otherwise a different featured dish every day
 * (rotates through all available featured dishes, so nothing repeats until the list is used up).
 */
export function dailyPick(items: MenuItem[], settings: Pick<Settings, "daily">, at: Date | number = Date.now()): MenuItem | undefined {
  const ok = items.filter((i) => i.available);
  if (settings.daily.mode === "manual" && settings.daily.itemId) {
    const chosen = ok.find((i) => i.id === settings.daily.itemId);
    if (chosen) return chosen;
  }
  const pool = ok.filter((i) => i.featured).sort(byOrder);
  const list = pool.length ? pool : ok.filter((i) => i.image).sort(byOrder);
  if (!list.length) return undefined;
  // step through the list with a stride that shares no divisor with its length: neighbours on the
  // menu land on different days and every dish gets its turn before anything repeats
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  let stride = list.length > 3 ? 3 : 1;
  while (gcd(stride, list.length) !== 1) stride++;
  return list[(dayNumber(at) * stride) % list.length];
}

/** The next few picks after today's (carousel "w tym tygodniu polecamy"). */
export function upcomingPicks(items: MenuItem[], settings: Pick<Settings, "daily">, count = 6): MenuItem[] {
  const seen = new Set<string>();
  const out: MenuItem[] = [];
  for (let i = 0; i < 40 && out.length < count; i++) {
    const p = dailyPick(items, { daily: { mode: "auto" } }, Date.now() + i * 86400000);
    if (p && !seen.has(p.id)) {
      seen.add(p.id);
      out.push(p);
    }
  }
  void settings;
  return out;
}

export const variantOf = (item: MenuItem, variantId?: string) => item.variants?.find((v) => v.id === variantId) ?? item.variants?.[0];
export const priceOf = (item: MenuItem, variantId?: string) => variantOf(item, variantId)?.price ?? item.price;
/** Packaging charged per piece on delivery / takeaway (0 when the item has none). */
export const packagingOf = (item: MenuItem, variantId?: string) => variantOf(item, variantId)?.packaging ?? item.packaging ?? 0;

/** EU allergen list (numbers as printed on Polish menus). */
export const allergenNames: Record<number, { pl: string; en: string; it: string }> = {
  1: { pl: "gluten", en: "gluten", it: "glutine" },
  2: { pl: "skorupiaki", en: "crustaceans", it: "crostacei" },
  3: { pl: "jaja", en: "eggs", it: "uova" },
  4: { pl: "ryby", en: "fish", it: "pesce" },
  5: { pl: "orzeszki ziemne", en: "peanuts", it: "arachidi" },
  6: { pl: "soja", en: "soy", it: "soia" },
  7: { pl: "mleko", en: "milk", it: "latte" },
  8: { pl: "orzechy", en: "nuts", it: "frutta a guscio" },
  9: { pl: "seler", en: "celery", it: "sedano" },
  10: { pl: "gorczyca", en: "mustard", it: "senape" },
  11: { pl: "sezam", en: "sesame", it: "sesamo" },
  12: { pl: "siarczyny", en: "sulphites", it: "solfiti" },
  13: { pl: "łubin", en: "lupin", it: "lupini" },
  14: { pl: "mięczaki", en: "molluscs", it: "molluschi" },
};
