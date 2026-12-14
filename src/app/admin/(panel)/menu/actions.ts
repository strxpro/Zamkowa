"use server";
/**
 * Server actions of the menu manager. Every action checks the admin session first, validates what
 * the browser sent (prices are whole grosze, computed again here) and returns the stored documents
 * so the screen can replace its optimistic guess with the truth.
 */
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import type { L10n } from "@/lib/i18n";
import { byOrder } from "@/lib/menu";
import { MAX_TOPPINGS, PIZZA_TOPPINGS } from "@/lib/parts";
import { posQueue } from "@/lib/pos";
import { accents, itemTags, type DishArt, type MenuCategory, type MenuChoice, type MenuItem, type MenuVariant } from "@/lib/types";
import { money } from "@/lib/util";
import { describeChange, plural, posItem, slugify, withRaisedPrices, type PriceRule } from "./logic";

type Fail = { error: string };

/* ───────────────────────── validation ───────────────────────── */

const text = (max: number) => z.string().trim().max(max, "Jeden z tekstów jest za długi.");
const l3 = (max: number) => z.object({ pl: text(max), en: text(max), it: text(max) });
const grosze = z.number().int("Cena musi być podana co do grosza.").min(0, "Cena nie może być ujemna.").max(1_000_000, "Ta cena jest za wysoka.");

const picture = z.string().max(600).regex(/^$|^\/(media|uploads)\/|^https:\/\//, "Nie rozpoznaję adresu zdjęcia.");
const artKinds = ["pizza", "pasta", "burger", "pita", "salad", "kids", "fries", "cold", "hot", "beer", "wine", "spirit"] as const satisfies readonly DishArt["kind"][];

const itemSchema = z.object({
  id: z.string().max(80).nullable(),
  /** a new dish made with "Duplikuj" lands right under this one */
  placeAfterId: z.string().max(80).optional(),
  categoryId: z.string().min(1).max(80),
  name: l3(80),
  description: l3(400),
  price: grosze,
  variants: z.array(z.object({ id: z.string().max(40), label: l3(40), price: grosze })).max(8, "Najwyżej 8 wariantów."),
  size: text(30),
  packaging: grosze,
  allergens: z.array(z.number().int().min(1).max(14)).max(14),
  tags: z.array(z.enum(itemTags)).max(itemTags.length),
  /** a real photograph (upload) */
  photo: picture,
  /** a ready 3D picture */
  image: picture,
  /** what the 3D picture is put together from; only toppings that exist as rendered layers are kept */
  art: z
    .object({
      kind: z.enum(artKinds),
      base: z.enum(["tomato", "rose", "pesto", "oil", "white"]).optional(),
      toppings: z.array(z.string().regex(/^[a-z_]{1,24}$/)).max(24).optional(),
    })
    .nullable(),
  /** pick one when ordering (the flavour of a sauce, the vegetable of a topping); `part` = its layer on the pizza picture */
  choices: z.array(z.object({ id: z.string().max(40), name: l3(40), part: z.string().regex(/^$|^[a-z_]{1,24}$/) })).max(40, "Najwyżej 40 pozycji do wyboru."),
  /** a topping: picked on the dishes of these categories, never ordered on its own */
  extraFor: z.array(z.string().max(80)).max(20),
  /** offered beside the dishes of these categories as a line of its own (a sauce beside a pizza) */
  sideFor: z.array(z.string().max(80)).max(20),
  available: z.boolean(),
  orderable: z.boolean(),
  featured: z.boolean(),
});
export type ItemInput = z.infer<typeof itemSchema>;

const categorySchema = z.object({
  id: z.string().max(80).nullable(),
  name: l3(40),
  note: l3(240),
  accent: z.enum(accents),
  hidden: z.boolean(),
});
export type CategoryInput = z.infer<typeof categorySchema>;

const ruleSchema = z.object({ amount: z.number().positive().max(100_000), unit: z.enum(["zl", "percent"]), round: z.boolean() });

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Coś się nie zgadza w formularzu.";
/** Empty English / Italian fall back to the Polish text, so every language always has something to show. */
const filled = (v: { pl: string; en: string; it: string }): L10n => ({ pl: v.pl, en: v.en || v.pl, it: v.it || v.pl });

/* ───────────────────────── POS ───────────────────────── */

/**
 * Tells the connected till about name / price / availability changes — after the response, so the
 * panel never waits for it. (`posQueue` does nothing while no POS is connected.)
 */
function tellPos(changes: { before?: MenuItem; after: MenuItem }[], summary?: string) {
  const lines = changes.map((c) => ({ item: c.after, line: describeChange(c.before, c.after) })).filter((c): c is { item: MenuItem; line: string } => c.line !== null);
  if (!lines.length) return;
  const text = summary ?? (lines.length > 4 ? `${lines.slice(0, 4).map((l) => l.line).join(" · ")} · i ${lines.length - 4} więcej` : lines.map((l) => l.line).join(" · "));
  const send = () => posQueue("menu.changed", { items: lines.map((l) => posItem(l.item)) }, text);
  try {
    after(send);
  } catch {
    void send();
  }
}

/* ───────────────────────── dishes ───────────────────────── */

export async function setItemFlag(id: string, flag: "available" | "orderable", value: boolean): Promise<{ item: MenuItem } | Fail> {
  await requireAdmin();
  if (flag !== "available" && flag !== "orderable") return { error: "Nieznany przełącznik." };
  const before = await db.get("items", id);
  if (!before) return { error: "Tego dania nie ma już w menu." };
  const item = await db.update("items", id, (doc) => {
    doc[flag] = Boolean(value);
    doc.updatedAt = new Date().toISOString();
  });
  if (!item) return { error: "Tego dania nie ma już w menu." };
  if (flag === "available") tellPos([{ before, after: item }]);
  return { item };
}

/** A pizza keeps only the toppings we have a rendered layer for (no doubles, at most MAX_TOPPINGS); other kinds carry no recipe. */
function cleanArt(art: DishArt): DishArt {
  if (art.kind !== "pizza") return { kind: art.kind };
  const toppings = [...new Set(art.toppings ?? [])].filter((k) => PIZZA_TOPPINGS.includes(k)).slice(0, MAX_TOPPINGS);
  return { kind: "pizza", base: art.base ?? "tomato", toppings };
}

export async function saveItem(raw: ItemInput): Promise<{ item: MenuItem } | Fail> {
  await requireAdmin();
  const parsed = itemSchema.safeParse(raw);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const input = parsed.data;
  if (!input.name.pl) return { error: "Wpisz nazwę dania." };
  if (input.variants.some((v) => !v.label.pl)) return { error: "Każdy wariant potrzebuje nazwy, np. „ø 30 cm”." };

  const [categories, items] = await Promise.all([db.list("categories"), db.list("items")]);
  if (!categories.some((c) => c.id === input.categoryId)) return { error: "Wybierz kategorię." };

  // variant ids are referenced by past orders: keep the given ones, letter the new ones
  const used = new Set<string>();
  const variants: MenuVariant[] = input.variants.map((v) => {
    let id = v.id && !used.has(v.id) ? v.id : "";
    if (!id) id = "abcdefghijklmnopqrstuvwxyz".split("").find((c) => !used.has(c) && !input.variants.some((x) => x.id === c)) ?? `v${used.size + 1}`;
    used.add(id);
    return { id, label: filled(v.label), price: v.price };
  });
  const price = variants.length ? Math.min(...variants.map((v) => v.price)) : input.price;

  // choice ids are kept in baskets and past orders: keep the given ones, name the new ones after their Polish name
  if (input.choices.some((c) => !c.name.pl)) return { error: "Każda pozycja do wyboru potrzebuje nazwy." };
  const taken = new Set<string>();
  const choices: MenuChoice[] = input.choices.map((c) => {
    let cid = c.id && !taken.has(c.id) ? c.id : "";
    if (!cid) {
      const base = slugify(c.name.pl).slice(0, 36) || "opcja";
      cid = base;
      for (let n = 2; taken.has(cid) || input.choices.some((x) => x !== c && x.id === cid); n++) cid = `${base}-${n}`;
    }
    taken.add(cid);
    return { id: cid, name: filled(c.name), ...(c.part && PIZZA_TOPPINGS.includes(c.part) ? { part: c.part } : {}) };
  });
  const known = new Set(categories.map((c) => c.id));
  const extraFor = [...new Set(input.extraFor)].filter((c) => known.has(c) && c !== input.categoryId);
  // a category takes a thing either on the dish or beside it, not both
  const sideFor = [...new Set(input.sideFor)].filter((c) => known.has(c) && c !== input.categoryId && !extraFor.includes(c));
  const now = new Date().toISOString();
  const top = items.reduce((m, i) => Math.max(m, i.order), 0);

  const fields = {
    categoryId: input.categoryId,
    name: filled(input.name),
    description: filled(input.description),
    price,
    variants: variants.length ? variants : undefined,
    size: input.size || undefined,
    allergens: input.allergens.length ? [...new Set(input.allergens)].sort((a, b) => a - b) : undefined,
    tags: input.tags.length ? itemTags.filter((t) => input.tags.includes(t)) : undefined,
    photo: input.photo || undefined,
    image: input.image || undefined,
    art: input.art ? cleanArt(input.art) : undefined,
    choices: choices.length ? choices : undefined,
    extraFor: extraFor.length ? extraFor : undefined,
    sideFor: sideFor.length ? sideFor : undefined,
    available: input.available,
    orderable: input.orderable,
    packaging: input.packaging || undefined,
    featured: input.featured || undefined,
    updatedAt: now,
  } satisfies Partial<MenuItem>;

  if (input.id) {
    const before = items.find((i) => i.id === input.id);
    if (!before) return { error: "Tego dania nie ma już w menu." };
    const item = await db.update("items", input.id, (doc) => {
      Object.assign(doc, fields);
      // a dish moved to another category goes to the end of it
      if (before.categoryId !== input.categoryId) doc.order = top + 1;
      const loose: Partial<MenuItem> = doc;
      for (const key of Object.keys(fields) as (keyof typeof fields)[]) if (fields[key] === undefined) delete loose[key];
    });
    if (!item) return { error: "Tego dania nie ma już w menu." };
    tellPos([{ before, after: item }]);
    return { item };
  }

  const base = slugify(input.name.pl) || "danie";
  let id = base;
  for (let n = 2; items.some((i) => i.id === id); n++) id = `${base}-${n}`;
  let order = top + 1;
  const siblings = items.filter((i) => i.categoryId === input.categoryId).sort(byOrder);
  const anchor = siblings.findIndex((i) => i.id === input.placeAfterId);
  if (anchor >= 0) order = anchor + 1 < siblings.length ? (siblings[anchor].order + siblings[anchor + 1].order) / 2 : siblings[anchor].order + 1;
  const item: MenuItem = JSON.parse(JSON.stringify({ id, ...fields, order })) as MenuItem;
  await db.save("items", item);
  tellPos([{ after: item }]);
  return { item };
}

export async function deleteItem(id: string): Promise<{ ok: true } | Fail> {
  await requireAdmin();
  const before = await db.get("items", id);
  if (!before) return { ok: true };
  await db.remove("items", id);
  // a deleted dish cannot stay as the hand-picked "polecamy dziś"
  const settings = await db.settings();
  if (settings.daily.itemId === id) await db.updateSettings((s) => void (s.daily = { ...s.daily, mode: "auto", itemId: undefined }));
  const gone = { ...before, available: false };
  const send = () => posQueue("menu.changed", { items: [{ ...posItem(gone), deleted: true }] }, `Usunięto z menu: ${before.name.pl}`);
  try {
    after(send);
  } catch {
    void send();
  }
  return { ok: true };
}

/** `ids` = every dish of the category in its new order. The category keeps its own slots among the other dishes. */
export async function reorderItems(categoryId: string, ids: string[]): Promise<{ items: MenuItem[] } | Fail> {
  await requireAdmin();
  const current = (await db.list("items")).filter((i) => i.categoryId === categoryId).sort(byOrder);
  if (!Array.isArray(ids) || ids.length !== current.length || new Set(ids).size !== ids.length || !current.every((i) => ids.includes(i.id))) return { error: "Lista dań zmieniła się w międzyczasie. Odśwież stronę i spróbuj jeszcze raz." };
  const slots = current.map((i) => i.order);
  for (let k = 1; k < slots.length; k++) slots[k] = Math.max(slots[k], slots[k - 1] + 1);
  const byId = new Map(current.map((i) => [i.id, i]));
  const changed: MenuItem[] = [];
  ids.forEach((id, k) => {
    const item = byId.get(id)!;
    if (item.order !== slots[k]) changed.push({ ...item, order: slots[k] });
  });
  await db.saveMany("items", changed);
  return { items: changed };
}

/** "Podnieś ceny w kategorii o … zł / %": recomputed here from the stored prices, never from the preview. */
export async function raisePrices(categoryId: string, rawRule: PriceRule): Promise<{ items: MenuItem[] } | Fail> {
  await requireAdmin();
  const parsed = ruleSchema.safeParse(rawRule);
  if (!parsed.success) return { error: "Podaj, o ile podnieść ceny." };
  const rule = parsed.data;
  if (rule.unit === "zl" && !Number.isInteger(rule.amount)) return { error: "Kwota musi być podana co do grosza." };
  if (rule.unit === "percent" && rule.amount > 300) return { error: "To za duża podwyżka — najwyżej 300%." };
  const category = await db.get("categories", categoryId);
  if (!category) return { error: "Nie ma takiej kategorii." };
  const now = new Date().toISOString();
  const changes = (await db.list("items"))
    .filter((i) => i.categoryId === categoryId)
    .map((before) => ({ before, after: { ...withRaisedPrices(before, rule), updatedAt: now } }))
    .filter((c) => JSON.stringify([c.before.price, c.before.variants]) !== JSON.stringify([c.after.price, c.after.variants]));
  if (!changes.length) return { error: "Po zaokrągleniu żadna cena się nie zmienia." };
  await db.saveMany(
    "items",
    changes.map((c) => c.after),
  );
  const n = changes.length;
  tellPos(changes, `${category.name.pl}: ceny w górę o ${rule.unit === "zl" ? money(rule.amount) : `${String(rule.amount).replace(".", ",")}%`} (${n} ${plural(n, "pozycja", "pozycje", "pozycji")})`);
  return { items: changes.map((c) => c.after) };
}

/* ───────────────────────── categories ───────────────────────── */

export async function saveCategory(raw: CategoryInput): Promise<{ category: MenuCategory } | Fail> {
  await requireAdmin();
  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const input = parsed.data;
  if (!input.name.pl) return { error: "Wpisz nazwę kategorii." };
  const note = input.note.pl ? filled(input.note) : undefined;

  if (input.id) {
    const category = await db.update("categories", input.id, (doc) => {
      doc.name = filled(input.name);
      doc.accent = input.accent;
      if (note) doc.note = note;
      else delete doc.note;
      if (input.hidden) doc.hidden = true;
      else delete doc.hidden;
    });
    return category ? { category } : { error: "Tej kategorii już nie ma." };
  }

  const all = await db.list("categories");
  const base = slugify(input.name.pl) || "kategoria";
  let id = base;
  for (let n = 2; all.some((c) => c.id === id || c.slug === id); n++) id = `${base}-${n}`;
  const category: MenuCategory = { id, slug: id, name: filled(input.name), accent: input.accent, order: all.reduce((m, c) => Math.max(m, c.order), 0) + 1, ...(note ? { note } : {}), ...(input.hidden ? { hidden: true } : {}) };
  await db.save("categories", category);
  return { category };
}

export async function setCategoryHidden(id: string, hidden: boolean): Promise<{ category: MenuCategory } | Fail> {
  await requireAdmin();
  const category = await db.update("categories", id, (doc) => {
    if (hidden) doc.hidden = true;
    else delete doc.hidden;
  });
  return category ? { category } : { error: "Tej kategorii już nie ma." };
}

/** Only an empty category can go: dishes are never deleted behind the owner's back. */
export async function deleteCategory(id: string): Promise<{ ok: true } | Fail> {
  await requireAdmin();
  const count = (await db.list("items")).filter((i) => i.categoryId === id).length;
  if (count) return { error: `W tej kategorii ${plural(count, "jest", "są", "jest")} jeszcze ${count} ${plural(count, "danie", "dania", "dań")}. Najpierw je przenieś albo usuń.` };
  await db.remove("categories", id);
  return { ok: true };
}

export async function reorderCategories(ids: string[]): Promise<{ categories: MenuCategory[] } | Fail> {
  await requireAdmin();
  const current = await db.list("categories");
  if (!Array.isArray(ids) || ids.length !== current.length || new Set(ids).size !== ids.length || !current.every((c) => ids.includes(c.id))) return { error: "Lista kategorii zmieniła się w międzyczasie. Odśwież stronę i spróbuj jeszcze raz." };
  const byId = new Map(current.map((c) => [c.id, c]));
  const changed: MenuCategory[] = [];
  ids.forEach((id, k) => {
    const category = byId.get(id)!;
    if (category.order !== k + 1) changed.push({ ...category, order: k + 1 });
  });
  await db.saveMany("categories", changed);
  return { categories: changed };
}
