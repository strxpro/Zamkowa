/**
 * "Może coś jeszcze?" — what to offer next to a basket, the way a till asks before you pay.
 * Pure: the server (POST /api/cart) and the ordering page run the same rule on the same menu.
 *
 * At most `max` things that are not in the basket yet, that can be ordered right now, never alcohol:
 *   1. one cold drink, when the basket has no drink;
 *   2. with a pizza in the basket: things from "Dodatki do pizzy" that stand on their own (a sauce,
 *      garlic sticks); a topping (`extraFor`) is never offered here: it is picked on the pizza itself,
 *      in the options sheet (options.tsx);
 *   3. sides (fries);
 *   4. otherwise cheap add-ons, bestsellers first.
 * The groups take turns, so the list is a drink, an extra and a side before a second extra.
 *
 * The menu has no "role" field, so a dish is recognised by what it is drawn as (`art.kind`) and,
 * failing that, by the id of its category in the seed (src/lib/seed/menu.ts).
 */
import type { MenuItem } from "@/lib/types";

export type Suggested = { item: MenuItem; variantId?: string };

const EXTRAS = "dodatki";
const COLD = "zimne";
const HOT = "gorace";
const ALCOHOL = ["piwo", "wino", "mocne"];
/** an add-on is something small: up to this price (grosze) */
const CHEAP = 2000;

const kind = (i: MenuItem) => i.art?.kind;
const isAlcohol = (i: MenuItem) => kind(i) === "beer" || kind(i) === "wine" || kind(i) === "spirit" || ALCOHOL.includes(i.categoryId);
const isCold = (i: MenuItem) => !isAlcohol(i) && (kind(i) === "cold" || i.categoryId === COLD);
const isDrink = (i: MenuItem) => isAlcohol(i) || isCold(i) || kind(i) === "hot" || i.categoryId === HOT;
const isPizza = (i: MenuItem) => kind(i) === "pizza" || i.categoryId === "pizza";
const isExtra = (i: MenuItem) => i.categoryId === EXTRAS;
const isSide = (i: MenuItem) => kind(i) === "fries";
/** a topping sold per pizza size ("do ø 30 cm"): it means nothing without a pizza */
const perPizza = (i: MenuItem) => isExtra(i) && Boolean(i.variants?.some((v) => v.label.pl?.includes("ø")));

const lowest = (i: MenuItem) => (i.variants?.length ? Math.min(...i.variants.map((v) => v.price)) : i.price);
const byPrice = (a: MenuItem, b: MenuItem) => lowest(a) - lowest(b) || a.order - b.order;
const byMenu = (a: MenuItem, b: MenuItem) => a.order - b.order;

export function suggest(menu: MenuItem[], lines: { itemId: string; variantId?: string }[], max = 4): Suggested[] {
  const byId = new Map(menu.map((i) => [i.id, i]));
  const basket = lines.flatMap((l) => {
    const item = byId.get(l.itemId);
    return item ? [{ item, variantId: l.variantId }] : [];
  });
  if (!basket.length || max <= 0) return [];

  const taken = new Set(lines.map((l) => l.itemId));
  const pool = menu.filter((i) => i.orderable && i.available && !taken.has(i.id) && !isAlcohol(i) && !i.extraFor?.length);
  const pizzas = basket.filter((l) => isPizza(l.item));

  const drink = basket.some((l) => isDrink(l.item)) ? [] : pool.filter(isCold).sort(byMenu).slice(0, 1);
  const extras = pizzas.length ? pool.filter(isExtra).sort((a, b) => Number(perPizza(a)) - Number(perPizza(b)) || byPrice(a, b)) : [];
  const sides = pool.filter(isSide).sort(byPrice);
  // a second drink is never offered; a per-pizza topping only next to a pizza (it is in `extras` then)
  const named = new Set([...drink, ...extras, ...sides]);
  const best = (i: MenuItem) => Number(i.tags?.includes("bestseller") ?? false);
  const addOns = pool.filter((i) => !named.has(i) && lowest(i) <= CHEAP && !isDrink(i) && !perPizza(i)).sort((a, b) => best(b) - best(a) || byPrice(a, b));

  // "ø 40 cm" in the basket → the topping "do ø 40 cm"
  const sizes = pizzas.flatMap((l) => (l.item.variants?.find((v) => v.id === l.variantId)?.label.pl ?? l.item.size ?? "").match(/\d+/g) ?? []);
  const variantFor = (item: MenuItem) => {
    if (!item.variants?.length) return undefined;
    const fits = perPizza(item) ? item.variants.find((v) => sizes.some((s) => v.label.pl?.includes(s))) : undefined;
    return (fits ?? [...item.variants].sort((a, b) => a.price - b.price)[0]).id;
  };

  const out: MenuItem[] = [];
  const groups = [drink, extras, sides, addOns];
  for (let round = 0; out.length < max && groups.some((g) => g.length > round); round++) {
    for (const g of groups) {
      const next = g[round];
      if (next && out.length < max) out.push(next);
    }
  }
  return out.map((item) => ({ item, variantId: variantFor(item) }));
}
