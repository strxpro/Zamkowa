/**
 * The basket as it is shown: every line with its name in the guest's language, today's price and
 * its picture, the lines that cannot be ordered any more, the sums, and the suggestions.
 * Pure: POST /api/cart builds it from the database for the basket sheet of every page; the
 * ordering page builds it from the menu and the quote it already has. Prices never come from the
 * browser's saved basket: that only holds ids and quantities.
 */
import { tie } from "@/lib/fill";
import { t, type Locale } from "@/lib/i18n";
import { packagingOf } from "@/lib/menu";
import type { MenuItem } from "@/lib/types";
import { lineKey, type Quote } from "./pricing";
import { suggest } from "./suggest";

/** what DishThumb draws a dish from (3D renders only: no photograph) */
export type Thumb = Pick<MenuItem, "id" | "categoryId" | "image" | "art">;

/** one thing that is or can be in the basket */
export type CartItem = { key: string; itemId: string; variantId?: string; name: string; /** the size: "ø 30 cm", "0,5 l" */ label?: string; unitPrice: number; packaging: number; thumb: Thumb };
export type CartViewLine = CartItem & { qty: number };
export type CartViewGone = { key: string; itemId: string; name?: string; reason: "item_gone" | "item_unavailable" };

export type CartView = {
  lines: CartViewLine[];
  gone: CartViewGone[];
  /** the sum of the dishes */
  subtotal: number;
  packagingFee: number;
  suggestions: CartItem[];
};

export const EMPTY_VIEW: CartView = { lines: [], gone: [], subtotal: 0, packagingFee: 0, suggestions: [] };

export function cartItem(item: MenuItem, variantId: string | undefined, locale: Locale): CartItem {
  const variant = item.variants?.find((v) => v.id === variantId);
  const name = t(item.name, locale);
  const label = (variant ? t(variant.label, locale) : item.size) || undefined;
  return {
    key: lineKey(item.id, variant?.id),
    itemId: item.id,
    ...(variant ? { variantId: variant.id } : {}),
    // a one-letter word stays with the next one ("zestaw z frytkami"), as everywhere on the site
    name: tie(name),
    // "Coca-Cola 0,5 l" already says its size
    label: label && !name.includes(label) ? tie(label) : undefined,
    unitPrice: variant?.price ?? item.price,
    packaging: packagingOf(item, variant?.id),
    thumb: { id: item.id, categoryId: item.categoryId, ...(item.image ? { image: item.image } : {}), ...(item.art ? { art: item.art } : {}) },
  };
}

/**
 * `quote` is computeQuote()'s answer for the basket (it decides what a line costs and what is gone);
 * `items` name and picture the lines; `menu` is what may be suggested: the dishes of the categories
 * shown on the ordering page (the same list as `items` there).
 */
export function cartView(quote: Pick<Quote, "lines" | "gone" | "subtotal" | "packagingFee">, items: MenuItem[], locale: Locale, menu: MenuItem[] = items, max = 4): CartView {
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines = quote.lines.flatMap((l): CartViewLine[] => {
    const item = byId.get(l.itemId);
    // computeQuote() already set the price and the packaging: only the words and the picture are added here
    return item ? [{ ...cartItem(item, l.variantId, locale), key: l.key, unitPrice: l.unitPrice, packaging: l.packaging, qty: l.qty }] : [{ key: l.key, itemId: l.itemId, variantId: l.variantId, name: l.name, unitPrice: l.unitPrice, packaging: l.packaging, qty: l.qty, thumb: { id: l.itemId, categoryId: "" } }];
  });
  const gone = quote.gone.map((g): CartViewGone => {
    const item = byId.get(g.itemId);
    return { key: g.key, itemId: g.itemId, ...(item ? { name: t(item.name, locale) } : {}), reason: g.reason };
  });
  const suggestions = lines.length ? suggest(menu, lines, max).map((s) => cartItem(s.item, s.variantId, locale)) : [];
  return { lines, gone, subtotal: quote.subtotal, packagingFee: quote.packagingFee, suggestions };
}
