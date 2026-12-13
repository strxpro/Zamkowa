/** Menu helpers — pure, usable on the server and in the browser. */
import { tie } from "./fill";
import { t, type Locale } from "./i18n";
import type { MenuCategory, MenuItem, MenuVariant, Settings } from "./types";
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

/* ── sizes in the guest's language ──
   The sizes of a dish with variants are translated by the owner ("mała" / "small" / "piccola").
   The one free-text size ("6 szt.", "duża", "0,5 l") is typed in Polish only: its few words are
   swapped here, and English gets a decimal point. */
const word = (w: string) => new RegExp(`(?<![\\p{L}\\d])(?:${w})(?![\\p{L}\\d])`, "giu");
const SIZE_WORDS: Record<Exclude<Locale, "pl">, [RegExp, string][]> = {
  en: [
    [word("szt\\.?|sztuk[ia]?"), "pcs"],
    [word("duż[yae]"), "large"],
    [word("mał[yae]"), "small"],
    [word("średni[ae]?"), "medium"],
    [word("ok\\."), "approx."],
  ],
  it: [
    [word("szt\\.?|sztuk[ia]?"), "pz"],
    [word("duż[yae]"), "grande"],
    [word("mał[ye]"), "piccolo"],
    [word("mała"), "piccola"],
    [word("średni[ae]?"), "medio"],
    [word("ok\\."), "ca."],
  ],
};
/** "6 szt." → "6 pcs" / "6 pz", "0,5 l" → "0.5 l" in English; Polish stays as typed. */
export function sizeText(text: string | undefined, locale: Locale): string | undefined {
  if (!text || locale === "pl") return text || undefined;
  let out = text;
  for (const [from, to] of SIZE_WORDS[locale]) out = out.replace(from, to);
  return locale === "en" ? out.replace(/(\d),(\d)/g, "$1.$2") : out;
}
/** The size printed beside a dish: the chosen variant's label, or the dish's own size. */
export const sizeLabel = (item: Pick<MenuItem, "size">, variant: Pick<MenuVariant, "label"> | undefined, locale: Locale): string | undefined => {
  const text = sizeText(variant ? t(variant.label, locale) : item.size, locale);
  return text ? tie(text) : undefined;
};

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
