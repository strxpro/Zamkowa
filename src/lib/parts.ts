/**
 * The pizza taken apart into 3D layers (scripts/blender/parts.py → public/media/3d/parts/): a plain
 * base per sauce and one picture per topping, all pixel-registered, so stacking them in the browser
 * reads as one render. A pizza the owner makes up in the panel gets its picture this way.
 * Every other dish with a 3D picture has its own set of parts (scripts/blender/layers.py → parts/<dish>/),
 * found from the address of its picture: see dishLayers.
 * Safe to import in client components.
 */
import manifest from "../../public/media/3d/parts/manifest.json";
import { render } from "./photos";
import type { DishArt, MenuItem } from "./types";

export const PIZZA_BASES: readonly string[] = manifest.pizza.bases;
export const PIZZA_TOPPINGS: readonly string[] = manifest.pizza.toppings;
export const partSrc = (name: string) => render(`/media/3d/parts/pizza/${name}.webp`);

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

/* ───────────────────────── every other dish in parts ───────────────────────── */

/** left, top, right, bottom of something in the square picture, as fractions of its side */
export type PartBox = readonly [number, number, number, number];
/** One part of a dish: its picture, the key of its name in d.menu.apart.parts (null: it has none), how many steps it rises when the dish comes apart (0 stays on the table), where it is in the picture. */
export type DishLayer = { src: string; name: string | null; level: number; box: PartBox };
/**
 * A dish taken apart. `whole` is the dish's own picture, the one render the lists show: it is what
 * rests on screen. `layers` are in drawing order, bottom-up: laid on `shadow` (the dish's shadow on
 * the table, alone) they give the dish again, lit as it is when its parts float, so with softer
 * shadows than in `whole`. `view` says how it was shot: from the side (a burger, a glass) or from
 * above (a plate, a bowl); `box` is where the dish stands in the picture, without its shadow.
 */
export type DishParts = { key: string; view: "side" | "plate"; box: PartBox; whole: string; shadow: string; layers: DishLayer[] };

type RawDish = { view: string; box: number[]; layers: { file: string; name: string | null; level: number; box: number[] }[] };
const DISHES: Record<string, RawDish | undefined> = manifest.dishes;
const box4 = (b: number[]): PartBox => [b[0] ?? 0, b[1] ?? 0, b[2] ?? 1, b[3] ?? 1];

/**
 * The parts of a dish that is not a pizza, found from its 3D picture (`/media/3d/burger/wolowy.webp` →
 * `parts/burger/wolowy/`); null when the picture has not been rendered in parts. Nothing is stored
 * with the dish: a picture chosen in the panel brings its parts along.
 */
export function dishLayers(item: Pick<MenuItem, "image"> | null | undefined): DishParts | null {
  const image = item?.image ?? "";
  const m = /^\/media\/3d\/(.+)\.webp$/.exec(image);
  const raw = m ? DISHES[m[1]] : undefined;
  if (!m || !raw || raw.layers.length < 2) return null;
  const at = (file: string) => render(`/media/3d/parts/${m[1]}/${file}.webp`);
  return {
    key: m[1],
    view: raw.view === "plate" ? "plate" : "side",
    box: box4(raw.box),
    whole: render(image),
    shadow: at("shadow"),
    layers: raw.layers.map((l) => ({ src: at(l.file), name: l.name, level: l.level, box: box4(l.box) })),
  };
}
