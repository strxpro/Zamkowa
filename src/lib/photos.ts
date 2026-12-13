/**
 * Stock photographs that stand for a whole category (not for one particular dish): the cut-outs of
 * the first screen and the pictures on the menu board. They are illustrative (Pexels licence, see
 * public/media/photo/README.md); swap the files to use the restaurant's own.
 */
/** Pictures are cached for a day by their address: raise this when a file is replaced under the same name. */
const REV = 2;
const cut = (name: string) => `/media/photo/cut/${name}.webp?v=${REV}`;
const pic = (name: string) => `/media/photo/${name}.webp?v=${REV}`;

const PIZZAS = ["pizza-salami", "pizza-veg", "pizza-pepperoni", "pizza-four", "pizza-stagioni"].map(cut);

type CategoryPhoto = { cut: string; /** shot from above: it may turn like a plate */ flat: boolean };

const byCategory: Record<string, CategoryPhoto> = {
  pizza: { cut: PIZZAS[0], flat: true },
  makarony: { cut: cut("spaghetti"), flat: true },
  burgery: { cut: cut("burger-classic"), flat: false },
  salatki: { cut: cut("salad"), flat: true },
  zimne: { cut: cut("juice"), flat: false },
  gorace: { cut: cut("coffee"), flat: false },
  piwo: { cut: cut("beer"), flat: false },
};

/** The picture of a category; the pizza changes with the day (`day` = any number that grows daily). */
export function categoryPhoto(categoryId: string, day = 0): CategoryPhoto | null {
  const p = byCategory[categoryId];
  if (!p) return null;
  return categoryId === "pizza" ? { ...p, cut: PIZZAS[((day % PIZZAS.length) + PIZZAS.length) % PIZZAS.length] } : p;
}

/** A cut-out (transparent background) is shown whole; any other photo fills its box. */
export const isCutout = (src: string) => src.includes("/cut/") || src.startsWith("/media/3d/");

/** Food and room photographs for the home page gallery, in hanging order. */
export const GALLERY = [
  { src: pic("oven"), ratio: "3/2" },
  { src: pic("margheritas"), ratio: "3/4" },
  { src: "/media/interior/01.webp", ratio: "4/3" },
  { src: pic("pizza-close"), ratio: "3/2" },
  { src: "/media/interior/04.webp", ratio: "4/3" },
  { src: pic("dough"), ratio: "2/3" },
  { src: pic("oven-pizzas"), ratio: "3/2" },
  { src: "/media/interior/06.webp", ratio: "4/3" },
  { src: pic("pasta-fork"), ratio: "3/2" },
  { src: "/media/interior/02.webp", ratio: "4/3" },
  { src: pic("table-top"), ratio: "3/2" },
  { src: "/media/interior/07.webp", ratio: "4/3" },
] as const;
