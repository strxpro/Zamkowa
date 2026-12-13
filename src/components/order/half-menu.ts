/**
 * The half-and-half builder's menu: which sizes there are and which pizzas can be a half in them.
 * Pure: GET /api/cart/halves builds it from the database; the rule itself (same size, the dearer
 * half's price, the higher packaging) lives in pricing.ts and is what the server charges.
 */
import { tie } from "@/lib/fill";
import { t, type Locale } from "@/lib/i18n";
import { byOrder, packagingOf } from "@/lib/menu";
import type { MenuItem, Settings } from "@/lib/types";
import { halfTitle, type CartItem, type Thumb } from "./cart-view";
import { canHalve, halfPair, halvesOn, lineKey, sizeKey } from "./pricing";

/** one size of one pizza: its own variant id, price and packaging (grosze) */
export type HalfSize = { variantId: string; price: number; packaging: number };
export type HalfChoice = { id: string; name: string; thumb: Thumb; available: boolean; /** by size key */ sizes: Record<string, HalfSize> };
export type HalfMenu = { enabled: boolean; /** smallest first; `key` is the same for every pizza of that size */ sizes: { key: string; label: string }[]; pizzas: HalfChoice[] };

/** The pizzas of a menu that can be put on a half right now. */
export const halvable = (items: MenuItem[]) => items.filter((i) => canHalve(i) && i.available).sort(byOrder);

export function halfMenu(items: MenuItem[], settings: Pick<Settings, "delivery">, locale: Locale): HalfMenu {
  const pizzas = items.filter(canHalve).sort(byOrder);
  // a size counts when at least two pizzas come in it
  const count = new Map<string, { label: string; n: number; price: number }>();
  for (const p of pizzas)
    for (const v of p.variants ?? []) {
      const key = sizeKey(v);
      const seen = count.get(key);
      if (seen) seen.n++;
      else count.set(key, { label: tie(t(v.label, locale)), n: 1, price: v.price });
    }
  const sizes = [...count.entries()]
    .filter(([key, s]) => key && s.n >= 2)
    .sort((a, b) => a[1].price - b[1].price)
    .map(([key, s]) => ({ key, label: s.label }));
  const keys = new Set(sizes.map((s) => s.key));
  const choices = pizzas
    .map((p): HalfChoice => ({
      id: p.id,
      name: tie(t(p.name, locale)),
      thumb: { id: p.id, categoryId: p.categoryId, ...(p.image ? { image: p.image } : {}), ...(p.art ? { art: p.art } : {}) },
      available: p.available,
      sizes: Object.fromEntries((p.variants ?? []).filter((v) => keys.has(sizeKey(v))).map((v) => [sizeKey(v), { variantId: v.id, price: v.price, packaging: packagingOf(p, v.id) }])),
    }))
    .filter((p) => Object.keys(p.sizes).length > 0);
  return { enabled: halvesOn(settings) && sizes.length > 0 && choices.filter((p) => p.available).length >= 2, sizes, pizzas: choices };
}

/**
 * The basket line two chosen halves make, as the builder shows and adds it: the pair in its one
 * order, the price of the dearer half. Null while it is not a half-and-half yet (a half missing,
 * the same pizza twice, a pizza that does not come in this size).
 */
export function halfItem(left: HalfChoice | undefined, right: HalfChoice | undefined, size: { key: string; label: string } | undefined): CartItem | null {
  if (!left || !right || !size || left.id === right.id) return null;
  const [a, b] = halfPair(left, right);
  const sa = a.sizes[size.key];
  const sb = b.sizes[size.key];
  if (!sa || !sb) return null;
  return { key: lineKey(a.id, sa.variantId, b.id), itemId: a.id, variantId: sa.variantId, halfId: b.id, name: halfTitle(a.name, b.name), label: size.label, unitPrice: Math.max(sa.price, sb.price), packaging: Math.max(sa.packaging, sb.packaging), thumb: a.thumb, half: b.thumb };
}
