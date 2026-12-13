/**
 * The basket as it is shown: every line with its name in the guest's language, today's price and
 * its picture, the lines that cannot be ordered any more, the sums, and the suggestions.
 * Pure: POST /api/cart builds it from the database for the basket sheet of every page; the
 * ordering page builds it from the menu and the quote it already has. Prices never come from the
 * browser's saved basket: that only holds ids and quantities.
 */
import { tie } from "@/lib/fill";
import { t, type Locale } from "@/lib/i18n";
import { packagingOf, sizeLabel } from "@/lib/menu";
import type { MenuItem } from "@/lib/types";
import { halfPair, lineKey, sameSize, type Quote } from "./pricing";
import { suggest } from "./suggest";

/** what DishThumb draws a dish from (3D renders only: no photograph) */
export type Thumb = Pick<MenuItem, "id" | "categoryId" | "image" | "art">;

/**
 * one thing that is or can be in the basket; a half-and-half pizza carries the other pizza too
 * (`halfId`, its picture in `half`) and is named "½ A + ½ B"
 */
export type CartItem = { key: string; itemId: string; variantId?: string; halfId?: string; name: string; /** the size: "ø 30 cm", "0,5 l" */ label?: string; unitPrice: number; packaging: number; thumb: Thumb; half?: Thumb };
export type CartViewLine = CartItem & { qty: number };
export type CartViewGone = { key: string; itemId: string; name?: string; reason: "item_gone" | "item_unavailable" };

/** "½ Margharita + ½ Capriciossa": each half stays with its name, and the plus with the second half, when the line breaks */
export const halfTitle = (a: string, b: string) => `½\u00a0${a} +\u00a0½\u00a0${b}`;
const thumbOf = (item: MenuItem): Thumb => ({ id: item.id, categoryId: item.categoryId, ...(item.image ? { image: item.image } : {}), ...(item.art ? { art: item.art } : {}) });

export type CartView = {
  lines: CartViewLine[];
  gone: CartViewGone[];
  /** the sum of the dishes */
  subtotal: number;
  packagingFee: number;
  suggestions: CartItem[];
};

export const EMPTY_VIEW: CartView = { lines: [], gone: [], subtotal: 0, packagingFee: 0, suggestions: [] };

export function cartItem(item: MenuItem, variantId: string | undefined, locale: Locale, /** the other pizza of a half-and-half */ half?: MenuItem): CartItem {
  const variant = item.variants?.find((v) => v.id === variantId);
  const other = half && half.id !== item.id && variant ? sameSize(half, variant) : undefined;
  if (half && variant && other) {
    // the pair in its one order (lineKey), the price of the dearer half, the higher packaging: the rule of computeQuote()
    const [a, b] = halfPair(item, half);
    const size = a === item ? variant : other;
    return {
      key: lineKey(a.id, size.id, b.id),
      itemId: a.id,
      variantId: size.id,
      halfId: b.id,
      name: halfTitle(tie(t(a.name, locale)), tie(t(b.name, locale))),
      label: sizeLabel(a, size, locale),
      unitPrice: Math.max(variant.price, other.price),
      packaging: Math.max(packagingOf(item, variant.id), packagingOf(half, other.id)),
      thumb: thumbOf(a),
      half: thumbOf(b),
    };
  }
  const name = t(item.name, locale);
  const label = sizeLabel(item, variant, locale);
  return {
    key: lineKey(item.id, variant?.id),
    itemId: item.id,
    ...(variant ? { variantId: variant.id } : {}),
    // a one-letter word stays with the next one ("zestaw z frytkami"), as everywhere on the site
    name: tie(name),
    // "Coca-Cola 0,5 l" already says its size (the name keeps the size as typed, the label may be translated)
    label: label && !name.includes(label) && !(item.size && !variant && name.includes(item.size)) ? label : undefined,
    unitPrice: variant?.price ?? item.price,
    packaging: packagingOf(item, variant?.id),
    thumb: thumbOf(item),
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
    return item ? [{ ...cartItem(item, l.variantId, locale, l.halfId ? byId.get(l.halfId) : undefined), key: l.key, unitPrice: l.unitPrice, packaging: l.packaging, qty: l.qty }] : [{ key: l.key, itemId: l.itemId, variantId: l.variantId, ...(l.halfId ? { halfId: l.halfId } : {}), name: l.name, unitPrice: l.unitPrice, packaging: l.packaging, qty: l.qty, thumb: { id: l.itemId, categoryId: "" } }];
  });
  const gone = quote.gone.map((g): CartViewGone => {
    const item = byId.get(g.itemId);
    const half = g.halfId ? byId.get(g.halfId) : undefined;
    const name = item && g.halfId ? (half ? halfTitle(tie(t(item.name, locale)), tie(t(half.name, locale))) : undefined) : item ? t(item.name, locale) : undefined;
    return { key: g.key, itemId: g.itemId, ...(name ? { name } : {}), reason: g.reason };
  });
  const suggestions = lines.length ? suggest(menu, lines, max).map((s) => cartItem(s.item, s.variantId, locale)) : [];
  return { lines, gone, subtotal: quote.subtotal, packagingFee: quote.packagingFee, suggestions };
}
