/** Pure menu helpers shared by the manager (browser) and its server actions — no Node, no React. */
import type { MenuItem } from "@/lib/types";
import { money } from "@/lib/util";

/* ───────────────────────── prices ───────────────────────── */

export const priceLabel = (item: Pick<MenuItem, "price" | "variants">) => (item.variants?.length ? item.variants.map((v) => money(v.price)).join(" · ") : money(item.price));

/** `amount`: grosze for "zl", a percentage (may have decimals) for "percent". */
export type PriceRule = { amount: number; unit: "zl" | "percent"; round: boolean };

export function raise(price: number, rule: PriceRule): number {
  const next = rule.unit === "zl" ? price + rule.amount : price * (1 + rule.amount / 100);
  return Math.max(0, rule.round ? Math.round(next / 50) * 50 : Math.round(next));
}

/** The item with every price raised by the rule (`price` stays the lowest variant price). */
export function withRaisedPrices(item: MenuItem, rule: PriceRule): MenuItem {
  if (!item.variants?.length) return { ...item, price: raise(item.price, rule) };
  const variants = item.variants.map((v) => ({ ...v, price: raise(v.price, rule) }));
  return { ...item, variants, price: Math.min(...variants.map((v) => v.price)) };
}

export type PriceRow = { key: string; name: string; before: number; after: number };

/** One row per price (a dish with two sizes gives two rows) — the preview table of the bulk change. */
export function pricePreview(items: MenuItem[], rule: PriceRule): PriceRow[] {
  return items.flatMap((item) =>
    item.variants?.length
      ? item.variants.map((v) => ({ key: `${item.id}:${v.id}`, name: `${item.name.pl} — ${v.label.pl}`, before: v.price, after: raise(v.price, rule) }))
      : [{ key: item.id, name: item.name.pl ?? "", before: item.price, after: raise(item.price, rule) }],
  );
}

/* ───────────────────────── what the till hears ───────────────────────── */

/** The shape sent to the POS with "menu.changed" (lib/pos.ts → posQueue): plain Polish names, grosze. */
export const posItem = (i: MenuItem) => ({
  id: i.id,
  name: i.name.pl ?? "",
  price: i.price,
  variants: i.variants?.map((v) => ({ id: v.id, label: v.label.pl ?? "", price: v.price })),
  available: i.available,
});

/**
 * One human line about a change the POS cares about (name, price, availability), or null when
 * nothing of that kind changed. `before` undefined = a new dish.
 */
export function describeChange(before: MenuItem | undefined, after: MenuItem): string | null {
  const name = after.name.pl ?? "";
  if (!before) return `Nowe danie: ${name} — ${priceLabel(after)}`;
  const parts: string[] = [];
  if ((before.name.pl ?? "") !== name) parts.push(`zmiana nazwy „${before.name.pl}” → „${name}”`);
  const sameShape = (before.variants?.length ?? 0) === (after.variants?.length ?? 0) && (after.variants ?? []).every((v) => before.variants?.some((b) => b.id === v.id));
  if (!sameShape) {
    if (priceLabel(before) !== priceLabel(after) || (before.variants ?? []).map((v) => v.label.pl).join("|") !== (after.variants ?? []).map((v) => v.label.pl).join("|"))
      parts.push(`nowe ceny: ${after.variants?.length ? after.variants.map((v) => `${v.label.pl} ${money(v.price)}`).join(", ") : money(after.price)}`);
  } else if (after.variants?.length) {
    for (const v of after.variants) {
      const old = before.variants!.find((b) => b.id === v.id)!;
      if (old.price !== v.price) parts.push(`${v.label.pl}: ${money(old.price)} → ${money(v.price)}`);
      else if ((old.label.pl ?? "") !== (v.label.pl ?? "")) parts.push(`wariant „${old.label.pl}” → „${v.label.pl}”`);
    }
  } else if (before.price !== after.price) parts.push(`${money(before.price)} → ${money(after.price)}`);
  if (before.available !== after.available) parts.push(after.available ? "znów dostępne" : "chwilowo niedostępne");
  return parts.length ? `${name}: ${parts.join("; ")}` : null;
}

/* ───────────────────────── small things ───────────────────────── */

/** "Napoje gorące" → "napoje-gorace" */
export const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/** Lower-case, no Polish marks — for the search box ("zboj" finds "Zbójnicki"). */
export const fold = (text: string) =>
  text
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Polish plural: 1 danie · 2 dania · 5 dań */
export const plural = (n: number, one: string, few: string, many: string) => {
  const d = n % 10;
  const h = n % 100;
  return n === 1 ? one : d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? few : many;
};
