/**
 * The pizza taken apart into 3D layers (scripts/blender/parts.py → public/media/3d/parts/): a plain
 * base per sauce and one picture per topping, all pixel-registered, so stacking them in the browser
 * reads as one render. A pizza the owner makes up in the panel gets its picture this way.
 * Safe to import in client components.
 */
import manifest from "../../public/media/3d/parts/manifest.json";
import type { DishArt } from "./types";

export const PIZZA_BASES: readonly string[] = manifest.pizza.bases;
export const PIZZA_TOPPINGS: readonly string[] = manifest.pizza.toppings;
export const partSrc = (name: string) => `/media/3d/parts/pizza/${name}.webp`;

/** At most this many toppings are stacked (more turns the pizza into noise and costs layers). */
export const MAX_TOPPINGS = 8;

/** The files a pizza is stacked from, bottom-up; null when this dish cannot be composed. */
export function pizzaStack(art: DishArt | undefined): string[] | null {
  if (art?.kind !== "pizza" || !PIZZA_BASES.length) return null;
  const base = art.base && PIZZA_BASES.includes(art.base) ? art.base : PIZZA_BASES.includes("tomato") ? "tomato" : PIZZA_BASES[0];
  const tops = [...new Set(art.toppings ?? [])].filter((k) => PIZZA_TOPPINGS.includes(k)).slice(0, MAX_TOPPINGS);
  return [`base-${base}`, ...tops.map((k) => `top-${k}`)];
}

/** One separate layer of a pizza: its file (see partSrc) and what it is; `key` names a sauce, a topping or a whole base. */
export type PizzaLayer = { file: string; kind: "base" | "dough" | "sauce" | "cheese" | "topping"; key?: string };

const PIZZA_LAYERS: readonly string[] = manifest.pizza.layers;
/** What each finished base is made of on top of the dough (BASES and render() in scripts/blender/parts.py). */
const BASE_PARTS: Record<string, { sauce?: string; cheese: string }> = {
  tomato: { sauce: "sauce-tomato", cheese: "cheese" },
  rose: { sauce: "sauce-rose", cheese: "cheese" },
  pesto: { sauce: "sauce-pesto", cheese: "cheese" },
  oil: { sauce: "sauce-oil", cheese: "cheese" },
  white: { cheese: "cheese-white" },
};

/**
 * Every layer of a pizza on its own, bottom-up: the dough, its sauce, its cheese, then the toppings
 * in the order of pizzaStack(). Laid on top of each other they give the same picture as that stack.
 * A base whose parts were not rendered stays one layer. null when the dish cannot be composed.
 */
export function pizzaLayers(art: DishArt | undefined): PizzaLayer[] | null {
  const stack = pizzaStack(art);
  if (!stack) return null;
  const base = stack[0].slice("base-".length);
  const parts = BASE_PARTS[base];
  const split = !!parts && [parts.sauce, parts.cheese, "dough"].every((k) => !k || PIZZA_LAYERS.includes(k));
  const under: PizzaLayer[] = split
    ? [{ file: "layer-dough", kind: "dough" }, ...(parts.sauce ? [{ file: `layer-${parts.sauce}`, kind: "sauce" as const, key: base }] : []), { file: `layer-${parts.cheese}`, kind: "cheese" }]
    : [{ file: stack[0], kind: "base", key: base }];
  return [...under, ...stack.slice(1).map((file) => ({ file, kind: "topping" as const, key: file.slice("top-".length) }))];
}

/** Polish names for the panel (it is Polish only). A key without a name is shown as it is. */
export const BASE_NAMES: Record<string, string> = {
  tomato: "sos pomidorowy",
  rose: "sos różowy",
  pesto: "pesto",
  oil: "oliwa czosnkowa",
  white: "biała, bez sosu",
};
export const TOPPING_NAMES: Record<string, string> = {
  bacon: "boczek",
  basil: "bazylia",
  bluecheese: "ser pleśniowy",
  broccoli: "brokuły",
  burrata: "burrata",
  camembert: "camembert",
  cherry: "pomidorki koktajlowe",
  chicken: "kurczak",
  chicken_spicy: "kurczak pikantny",
  chilli: "chilli",
  chives: "szczypiorek",
  corn: "kukurydza",
  cranberry: "żurawina",
  egg: "jajko",
  ham: "szynka",
  herb: "zioła",
  mascarpone: "mascarpone",
  mozzarella: "mozzarella",
  mozz_blob: "mozzarella w kleksach",
  mushroom: "pieczarki",
  olive: "oliwki",
  onion: "cebula",
  onion_red: "czerwona cebula",
  oregano: "oregano",
  oscypek: "ser góralski",
  parma: "szynka parmeńska",
  parsley: "pietruszka",
  pear: "gruszka",
  pepper: "papryka",
  pepper_green: "papryczki pepperoni",
  pepper_red: "czerwone papryczki",
  pickle: "ogórek kiszony",
  pineapple: "ananas",
  pistachio: "pistacje",
  porcini: "borowiki",
  rocket: "rukola",
  salami: "salami",
  salami_spicy: "salami pikantne",
  sausage: "kiełbasa",
  shrimp: "krewetki",
  sundried: "suszone pomidory",
  tomato: "pomidor",
  tuna: "tuńczyk",
  yellow_pool: "żółty ser",
};
