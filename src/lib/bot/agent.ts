import "server-only";
/**
 * The owner's assistant: turns one sentence (typed or dictated) into validated actions.
 *
 *   think()    the model sees a compact snapshot of the restaurant and answers {"reply","actions"}
 *   propose()  every action is checked against the data and described in one human line (the plan)
 *   execute()  applies a plan, keeps an undo snapshot of the touched documents for 24 h,
 *              tells the POS about menu / hours changes (lib/pos.ts → one more ✅ there)
 *
 * Content changes (menu, hours, texts, notices, reviews, mails) are applied only after the owner's
 * ✅; harmless operations (order status, table state, lists) at once — see isInstant().
 * Used by the Telegram bot (lib/bot/handle.ts) and the simulator in the panel (/admin/connect).
 */
import { z } from "zod";
import { aiProviders, askJson, translateAll, type ChatMsg } from "../ai";
import { createReservation } from "../availability";
import { db, kv } from "../db";
import { getDict } from "../dict";
import { hoursOn, openState } from "../hours";
import { same, t, type L10n } from "../i18n";
import { byOrder } from "../menu";
import { isOpenOrder, orderStatusLabel, setOrderStatus } from "../orders";
import { posQueue } from "../pos";
import { reservationStatusLabel, setReservationStatus } from "../reservations";
import { replyToReview, setReviewStatus } from "../reviews";
import { itemTags, type CollectionName, type ItemTag, type Collections, type Mail, type MenuCategory, type MenuItem, type Order, type OrderStatus, type Reservation, type Review, type Settings, type Table } from "../types";
import { addDays, clock, instant, local, longDate, money, toMin } from "../util";
import { ignoreMail, sendReply, senderName } from "./mailbox";
import { books, dayName, dayStats, orderLine, reservationLine, stars, tableLabels, type Books } from "./report";

/* ───────────────────────── small helpers ───────────────────────── */

const DAYS = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];
const pl = (v: L10n | string | undefined) => t(v, "pl");
const short = (s = "", n = 140) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const gr = (zl: number) => Math.round(zl * 100);
/** "32" / "24,90" — a price without the currency (for "32 → 34 zł") */
const bare = (grosze: number) => money(grosze).replace(/\s*zł$/, "");
const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
/** lower-case, no diacritics, no punctuation: "Margharita!" and "margarita" compare well */
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** time-sortable id (kv.prune can drop the old ones by prefix) */
export const newId = () => `${Date.now().toString(36).padStart(9, "0")}${Math.random().toString(36).slice(2, 6)}`;
/** what the model is given instead of a long uuid */
const refOf = (id: string) => (id.length <= 16 ? id : id.slice(0, 8));

/* ───────────────────────── actions (validated) ───────────────────────── */

const ref = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .pipe(z.string().min(1).max(80));
const num = (min: number, max: number) =>
  z.preprocess((v) => (typeof v === "string" ? Number(v.replace(",", ".").replace(/[^\d.-]/g, "") || NaN) : v), z.number().min(min).max(max));
const zl = num(0, 5000);
const bool = z.preprocess((v) => (v === "true" || v === "tak" ? true : v === "false" || v === "nie" ? false : v), z.boolean());
const hhmm = z
  .string()
  .trim()
  .regex(/^([01]?\d|2[0-4])[:.][0-5]\d$/)
  .transform((s) => s.replace(".", ":").padStart(5, "0").replace(/^24:/, "00:"));
const ymd = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/);
const words = (max: number) => z.string().trim().min(1).max(max);
const day = num(0, 7).transform((n) => Math.round(n) % 7);
/** dish labels: the model's near-misses ("veg", "wege", "ostre") are mapped, unknown ones dropped */
const TAG_ALIASES: Record<string, ItemTag> = { veg: "vegetarian", vege: "vegetarian", wege: "vegetarian", wegetarianskie: "vegetarian", weganskie: "vegan", ostre: "spicy", hot: "spicy", nowosc: "new", nowe: "new", hit: "bestseller", regionalne: "regional", dzieci: "kids", bezglutenowe: "gluten_free", "gluten-free": "gluten_free", glutenfree: "gluten_free" };
const tags = z.preprocess(
  (v) =>
    Array.isArray(v)
      ? [...new Set(v.map((x) => String(x).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l")).map((x) => TAG_ALIASES[x] ?? x).filter((x) => (itemTags as readonly string[]).includes(x)))]
      : v,
  z.array(z.enum(itemTags)).max(8),
);

export const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("item.price"), id: ref, price: zl.optional(), delta: num(-500, 500).optional(), variants: z.array(z.object({ id: ref, price: zl })).max(8).optional() }),
  z.object({ type: z.literal("item.available"), id: ref, available: bool }),
  z.object({
    type: z.literal("item.update"),
    id: ref,
    set: z
      .object({
        name: words(80),
        description: z.string().trim().max(400),
        tags,
        featured: bool,
        orderable: bool,
        size: z.string().trim().max(40),
        categoryId: ref,
        allergens: z.array(num(1, 14)).max(14),
        packaging: zl,
      })
      .partial(),
  }),
  z.object({
    type: z.literal("item.create"),
    categoryId: ref,
    name: words(80),
    description: z.string().trim().max(400).optional(),
    price: zl.optional(),
    variants: z.array(z.object({ label: words(40), price: zl })).min(2).max(6).optional(),
    size: z.string().trim().max(40).optional(),
    tags: tags.optional(),
    orderable: bool.optional(),
    featured: bool.optional(),
  }),
  z.object({ type: z.literal("item.remove"), id: ref }),
  z.object({ type: z.literal("item.photo"), id: ref }),
  z.object({ type: z.literal("category.update"), id: ref, set: z.object({ name: words(60), note: z.string().trim().max(300), hidden: bool }).partial() }),
  z.object({ type: z.literal("daily.set"), mode: z.enum(["auto", "manual"]).optional(), itemId: ref.optional(), note: z.string().trim().max(200).optional() }),
  z.object({ type: z.literal("hours.set"), days: z.array(day).min(1).max(7), open: hhmm.optional(), close: hhmm.optional(), closed: bool.optional() }),
  z.object({ type: z.literal("special.add"), date: ymd, closed: bool.optional(), open: hhmm.optional(), close: hhmm.optional(), note: z.string().trim().max(200).optional() }),
  z.object({ type: z.literal("special.remove"), date: ymd }),
  z.object({ type: z.literal("notice.set"), text: words(240), tone: z.enum(["info", "warn"]).optional(), until: z.string().trim().max(40).optional() }),
  z.object({ type: z.literal("notice.clear") }),
  z.object({ type: z.literal("delivery.pause"), note: z.string().trim().max(200).optional() }),
  z.object({ type: z.literal("delivery.resume") }),
  z.object({ type: z.literal("delivery.delay"), minutes: num(0, 240) }),
  z.object({ type: z.literal("reservations.toggle"), enabled: bool }),
  z.object({ type: z.literal("text.set"), key: z.string().trim().max(120).optional(), find: z.string().trim().max(200).optional(), text: words(1200) }),
  z.object({ type: z.literal("order.status"), code: ref, status: z.enum(["accepted", "preparing", "ready", "on_the_way", "delivered", "picked_up", "cancelled"]), etaMin: num(1, 300).optional() }),
  z.object({ type: z.literal("order.list") }),
  z.object({
    type: z.literal("reservation.create"),
    date: ymd,
    time: hhmm,
    guests: num(1, 200),
    name: words(80),
    phone: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().max(40)).optional(),
    email: z.string().trim().max(120).optional(),
    note: z.string().trim().max(300).optional(),
    occasion: z.string().trim().max(80).optional(),
    tables: z.array(ref).max(8).optional(),
    source: z.enum(["phone", "telegram"]).optional(),
  }),
  z.object({ type: z.literal("reservation.status"), code: ref, status: z.enum(["confirmed", "seated", "completed", "no_show", "cancelled"]) }),
  z.object({ type: z.literal("reservation.list"), date: ymd.optional() }),
  z.object({ type: z.literal("table.live"), label: ref, live: z.enum(["free", "occupied", "blocked"]), minutes: num(1, 720).optional(), note: z.string().trim().max(80).optional() }),
  z.object({ type: z.literal("review.publish"), id: ref }),
  z.object({ type: z.literal("review.hide"), id: ref }),
  z.object({ type: z.literal("review.reply"), id: ref, text: words(1500) }),
  z.object({ type: z.literal("mail.reply"), id: ref, text: z.string().trim().max(6000).optional() }),
  z.object({ type: z.literal("mail.ignore"), id: ref }),
  z.object({ type: z.literal("undo") }),
]);
export type Action = z.infer<typeof ActionSchema>;
type A<T extends Action["type"]> = Extract<Action, { type: T }>;

/** Models write `null` for "not given" and sometimes "item_price" / `day: 1`: tidy that before validating. */
function tidy(raw: unknown): unknown {
  if (Array.isArray(raw)) return raw.map(tidy);
  if (raw && typeof raw === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) if (v !== null && v !== undefined) out[k] = tidy(v);
    return out;
  }
  return raw;
}
function normalise(raw: unknown): unknown {
  const a = tidy(raw);
  if (!a || typeof a !== "object" || Array.isArray(a)) return a;
  const o = a as Record<string, unknown>;
  if (typeof o.type === "string") o.type = o.type.trim().toLowerCase().replace(/[_\s]+/g, ".");
  if (o.type === "hours.set" && o.days === undefined && o.day !== undefined) o.days = o.day;
  if (o.type === "hours.set" && o.days !== undefined && !Array.isArray(o.days)) o.days = [o.days];
  return o;
}

/** Validate whatever the model put in "actions". Invalid entries are reported, never guessed. */
export function parseActions(list: unknown): { actions: Action[]; rejected: string[] } {
  const actions: Action[] = [];
  const rejected: string[] = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const a = normalise(raw);
    const r = ActionSchema.safeParse(a);
    if (r.success) actions.push(r.data);
    else {
      const type = a && typeof a === "object" && "type" in a ? String((a as { type: unknown }).type) : "?";
      const issue = r.error.issues[0];
      rejected.push(`Nie zrozumiałem jednej rzeczy (${type}${issue?.path.length ? `: ${issue.path.join(".")}` : ""}) — powiedz ją jeszcze raz.`);
    }
  }
  return { actions, rejected };
}

/** Applied at once, without the plan + ✅ step: harmless day-to-day operations and lists. */
export const isInstant = (a: Action) =>
  a.type === "order.list" ||
  a.type === "reservation.list" ||
  a.type === "table.live" ||
  a.type === "undo" ||
  (a.type === "order.status" && a.status !== "cancelled") ||
  (a.type === "reservation.status" && a.status !== "cancelled");

/* ───────────────────────── the world the assistant sees ───────────────────────── */

export type World = Books & { categories: MenuCategory[] };

export async function world(): Promise<World> {
  const [b, categories] = await Promise.all([books(), db.list("categories")]);
  return { ...b, categories };
}

const title = (w: World, it: MenuItem) => {
  const name = pl(it.name);
  const twins = w.items.filter((x) => norm(pl(x.name)) === norm(name));
  if (twins.length < 2) return name;
  const cat = pl(w.categories.find((c) => c.id === it.categoryId)?.name);
  const sameCat = twins.filter((x) => x.categoryId === it.categoryId).length > 1;
  return `${name} (${[cat, sameCat ? it.size : ""].filter(Boolean).join(", ")})`;
};

/** A dish by id — or, when the model passed a name, by the closest unambiguous name. */
export function findItem(w: Pick<World, "items" | "categories">, given: string): MenuItem {
  const exact = w.items.find((i) => i.id === given);
  if (exact) return exact;
  const q = norm(given);
  const hits = (test: (i: MenuItem) => boolean) => w.items.filter(test);
  for (const list of [hits((i) => norm(i.id) === q), hits((i) => norm(pl(i.name)) === q), hits((i) => q.length >= 4 && (norm(pl(i.name)).includes(q) || norm(i.id).includes(q)))]) {
    if (list.length === 1) return list[0];
    if (list.length > 1) throw new Error(`„${given}” pasuje do kilku dań: ${list.map((i) => `${pl(i.name)} (${pl(w.categories.find((c) => c.id === i.categoryId)?.name)})`).join(", ")} — o które chodzi?`);
  }
  throw new Error(`Nie znam dania „${given}”.`);
}

/** Dishes whose Polish name appears in a free text (photo captions when no AI answers). */
export function itemsNamedIn(w: Pick<World, "items">, text: string): MenuItem[] {
  const q = ` ${norm(text)} `;
  return w.items.filter((i) => {
    const name = norm(pl(i.name));
    return name.length >= 4 && q.includes(` ${name} `);
  });
}

function findCategory(w: World, given: string): MenuCategory {
  const q = norm(given);
  const c = w.categories.find((x) => x.id === given) ?? w.categories.find((x) => norm(x.id) === q || norm(x.slug) === q || norm(pl(x.name)) === q);
  if (!c) throw new Error(`Nie znam kategorii „${given}” (są: ${w.categories.map((x) => pl(x.name)).join(", ")}).`);
  return c;
}

function findVariant(it: MenuItem, given: string) {
  const q = norm(given);
  const list = it.variants ?? [];
  const v = list.find((x) => x.id === given) ?? list.find((x) => norm(pl(x.label)) === q) ?? list.find((x) => q.length >= 2 && norm(pl(x.label)).split(" ").includes(q)) ?? list.find((x) => q.length >= 3 && norm(pl(x.label)).includes(q));
  if (!v) throw new Error(`„${pl(it.name)}” nie ma wariantu „${given}” (są: ${list.map((x) => pl(x.label)).join(", ")}).`);
  return v;
}

const digits = (s: string) => s.replace(/\D/g, "");

function findOrder(w: World, given: string): Order {
  const code = given.toUpperCase().replace(/\s+/g, "");
  const newest = [...w.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const o = newest.find((x) => x.code.toUpperCase() === code) ?? (digits(code) ? (newest.find((x) => isOpenOrder(x) && digits(x.code) === digits(code)) ?? newest.find((x) => digits(x.code) === digits(code))) : undefined);
  if (!o) throw new Error(`Nie widzę zamówienia ${given} (szukam w ostatnich 3 dniach).`);
  return o;
}

function findReservation(w: World, given: string): Reservation {
  const code = given.toUpperCase().replace(/\s+/g, "");
  const today = local().date;
  const near = [...w.reservations].sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(today)) - Math.abs(Date.parse(b.date) - Date.parse(today)));
  const r = near.find((x) => x.code.toUpperCase() === code) ?? (digits(code) ? near.find((x) => digits(x.code) === digits(code)) : undefined);
  if (!r) throw new Error(`Nie widzę rezerwacji ${given}.`);
  return r;
}

function findTable(w: World, given: string): Table {
  const q = norm(given).replace(/^(stolik|stol|table|nr|numer)\s*/, "");
  const tb = w.tables.find((x) => x.id === given) ?? w.tables.find((x) => norm(x.label) === q) ?? w.tables.find((x) => x.id === `t${q}`);
  if (!tb) throw new Error(`Nie ma stolika „${given}” (są: ${w.tables.map((x) => x.label).join(", ")}).`);
  return tb;
}

function byRef<T extends { id: string }>(list: T[], given: string, what: string): T {
  const exact = list.find((x) => x.id === given);
  if (exact) return exact;
  const hits = list.filter((x) => x.id.startsWith(given));
  if (hits.length === 1) return hits[0];
  throw new Error(hits.length ? `„${given}” pasuje do kilku ${what} — wskaż dokładniej.` : `Nie widzę ${what} „${given}”.`);
}
const findReview = (w: World, given: string): Review => byRef(w.reviews, given, "opinii");
const findMail = (w: World, given: string): Mail =>
  byRef(
    w.mails.filter((m) => m.direction === "in"),
    given,
    "wiadomości",
  );

/** texts that live in the settings themselves (the rest are dictionary keys overridden through `settings.texts`) */
const SETTING_TEXTS = ["tagline", "about"] as const;
const isSettingText = (key: string): key is (typeof SETTING_TEXTS)[number] => (SETTING_TEXTS as readonly string[]).includes(key);

/** Every editable text of the site: key (dictionary path, or "tagline" / "about") → current Polish text. */
function siteTexts(w: World): [string, string][] {
  const out: [string, string][] = [];
  const walk = (node: unknown, path: string) => {
    if (typeof node === "string") out.push([path, node]);
    else if (node && typeof node === "object" && !Array.isArray(node)) for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k);
  };
  for (const key of SETTING_TEXTS) if (w.settings[key].pl) out.push([key, w.settings[key].pl]);
  walk(getDict("pl", w.settings.texts), "");
  return out;
}

function findText(w: World, a: A<"text.set">): { key: string; current: string } {
  const all = siteTexts(w);
  const byKey = a.key ? all.find(([k]) => k === a.key) : undefined;
  if (byKey) return { key: byKey[0], current: byKey[1] };
  const q = norm(a.find ?? a.key ?? "");
  if (q.length < 3) throw new Error("Który tekst na stronie zmienić? Podaj kilka słów z obecnego tekstu.");
  const hits = all.filter(([, v]) => norm(v).includes(q));
  const pool = hits.length ? hits : all.filter(([, v]) => norm(v).length >= 12 && q.includes(norm(v)));
  if (!pool.length) throw new Error(`Nie znalazłem na stronie tekstu „${short(a.find ?? a.key ?? "", 60)}”.`);
  const [key, current] = pool.sort((x, y) => x[1].length - y[1].length)[0];
  return { key, current };
}

/** "20:00" (today, or tomorrow when that hour has passed), "2026-12-24", "2026-12-24 18:00" or an ISO instant → ISO */
function untilIso(v: string): string {
  const now = local();
  const hm = v.match(/^(\d{1,2})[:.](\d{2})$/);
  if (hm) {
    const time = `${hm[1].padStart(2, "0")}:${hm[2]}`;
    return instant(toMin(time) > now.minutes ? now.date : addDays(now.date, 1), time).toISOString();
  }
  const dt = v.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s]+(\d{1,2})[:.](\d{2}))?$/);
  if (dt) return instant(dt[1], dt[2] ? `${dt[2].padStart(2, "0")}:${dt[3]}` : "23:59").toISOString();
  const ms = Date.parse(v);
  if (Number.isFinite(ms)) return new Date(ms).toISOString();
  throw new Error(`Nie rozumiem terminu „${v}” — podaj godzinę (np. 20:00) albo datę.`);
}
/** "2026-12-12 20:00" of a stored instant (the raw value when it is not a date) */
const whenText = (v: string) => (Number.isFinite(Date.parse(v)) ? `${local(v).date} ${local(v).time}` : v);
const untilText = (iso: string) => {
  const at = local(iso);
  return at.date === local().date ? `do ${at.time}` : `do ${longDate(at.date, "pl", { day: "numeric", month: "long" })}, ${at.time}`;
};

/* ───────────────────────── price changes ───────────────────────── */

type PriceChange = { base?: number; variants?: Map<string, number>; text: string };

function pricePlan(it: MenuItem, a: A<"item.price">): PriceChange {
  const sane = (n: number) => {
    if (!(n > 0) || n > 200_000) throw new Error(`Cena ${money(n)} dla „${pl(it.name)}” wygląda na pomyłkę.`);
    return n;
  };
  if (it.variants?.length) {
    const next = new Map<string, number>();
    if (a.delta !== undefined) for (const v of it.variants) next.set(v.id, v.price + gr(a.delta));
    for (const v of a.variants ?? []) next.set(findVariant(it, v.id).id, gr(v.price));
    if (!next.size && a.price !== undefined && it.variants.length === 1) next.set(it.variants[0].id, gr(a.price));
    if (!next.size) throw new Error(`„${pl(it.name)}” ma warianty (${it.variants.map((v) => `${pl(v.label)} ${money(v.price)}`).join(", ")}) — podaj cenę każdego.`);
    const changed = it.variants.filter((v) => next.has(v.id) && next.get(v.id) !== v.price);
    if (!changed.length) throw new Error(`„${pl(it.name)}” ma już takie ceny.`);
    return { variants: new Map(changed.map((v) => [v.id, sane(next.get(v.id)!)])), text: changed.map((v) => `${pl(v.label)} ${bare(v.price)} → ${money(next.get(v.id)!)}`).join(", ") };
  }
  const to = a.price !== undefined ? gr(a.price) : a.delta !== undefined ? it.price + gr(a.delta) : a.variants?.length === 1 ? gr(a.variants[0].price) : undefined;
  if (to === undefined) throw new Error(`Jaka ma być nowa cena „${pl(it.name)}”?`);
  if (to === it.price) throw new Error(`„${pl(it.name)}” kosztuje już ${money(to)}.`);
  return { base: sane(to), text: `${bare(it.price)} → ${money(to)}` };
}

/* ───────────────────────── orders: what a spoken status means ───────────────────────── */

const RANK: Record<OrderStatus, number> = { new: 0, accepted: 1, preparing: 2, ready: 3, on_the_way: 4, delivered: 5, picked_up: 5, cancelled: 9 };

function orderTarget(o: Order, status: A<"order.status">["status"]): OrderStatus {
  if (o.type === "pickup" && status === "on_the_way") throw new Error(`${o.code} to odbiór osobisty — nie wyjeżdża. Powiedz „gotowe” albo „odebrane”.`);
  if (status === "delivered" || status === "picked_up") return o.type === "pickup" ? "picked_up" : "delivered";
  return status;
}

/* ───────────────────────── the plan: one human line per action ───────────────────────── */

const yes = (v: boolean) => (v ? "tak" : "nie");
const LIVE: Record<Table["live"], string> = { free: "wolny", occupied: "zajęty", blocked: "zablokowany" };

/** One line of the plan. Throws (in Polish) when the action cannot be carried out as given. */
export function describe(a: Action, w: World): string {
  switch (a.type) {
    case "item.price": {
      const it = findItem(w, a.id);
      return `💰 ${title(w, it)}: ${pricePlan(it, a).text}`;
    }
    case "item.available": {
      const it = findItem(w, a.id);
      return a.available ? `✅ ${title(w, it)}: znowu w sprzedaży` : `🚫 ${title(w, it)}: chwilowo niedostępne`;
    }
    case "item.update": {
      const it = findItem(w, a.id);
      const s = a.set;
      const parts = [
        s.name !== undefined ? `nazwa „${pl(it.name)}” → „${s.name}”` : "",
        s.description !== undefined ? `opis → „${short(s.description, 160)}”` : "",
        s.tags ? `oznaczenia: ${s.tags.join(", ") || "brak"}` : "",
        s.featured !== undefined ? `polecane: ${yes(s.featured)}` : "",
        s.orderable !== undefined ? `zamawianie online: ${yes(s.orderable)}` : "",
        s.size !== undefined ? `wielkość: ${s.size || "—"}` : "",
        s.categoryId !== undefined ? `kategoria: ${pl(findCategory(w, s.categoryId).name)}` : "",
        s.allergens ? `alergeny: ${s.allergens.join(", ") || "brak"}` : "",
        s.packaging !== undefined ? `opakowanie: ${money(gr(s.packaging))}` : "",
      ].filter(Boolean);
      if (!parts.length) throw new Error(`Co zmienić w „${pl(it.name)}”?`);
      return `✏️ ${title(w, it)}: ${parts.join(" · ")}${s.name !== undefined || s.description ? " (+ angielski i włoski)" : ""}`;
    }
    case "item.create": {
      const c = findCategory(w, a.categoryId);
      if (a.price === undefined && !a.variants?.length) throw new Error(`Ile ma kosztować „${a.name}”?`);
      const price = a.variants?.length ? a.variants.map((v) => `${v.label} ${money(gr(v.price))}`).join(" / ") : money(gr(a.price!));
      return `➕ Nowe w „${pl(c.name)}”: ${a.name} — ${price}${a.description ? ` · „${short(a.description, 160)}”` : ""} (+ angielski i włoski)`;
    }
    case "item.remove":
      return `🗑 Usuń z menu na stałe: ${title(w, findItem(w, a.id))}`;
    case "item.photo":
      return `🖼 Zdjęcie → ${title(w, findItem(w, a.id))}`;
    case "category.update": {
      const c = findCategory(w, a.id);
      const parts = [a.set.name !== undefined ? `nazwa → „${a.set.name}”` : "", a.set.note !== undefined ? `dopisek → „${short(a.set.note, 140) || "—"}”` : "", a.set.hidden !== undefined ? (a.set.hidden ? "ukryj na stronie" : "pokaż na stronie") : ""].filter(Boolean);
      if (!parts.length) throw new Error(`Co zmienić w kategorii „${pl(c.name)}”?`);
      return `📂 Kategoria ${pl(c.name)}: ${parts.join(" · ")}`;
    }
    case "daily.set": {
      if (a.itemId === undefined && (a.mode ?? "auto") === "auto") return `⭐ Dziś polecamy: znowu automatycznie (codziennie inne danie)${a.note ? ` · „${a.note}”` : ""}`;
      if (a.itemId === undefined) throw new Error("Które danie polecić dziś?");
      const it = findItem(w, a.itemId);
      if (!it.available) throw new Error(`„${pl(it.name)}” jest teraz wyłączone — najpierw je włącz.`);
      return `⭐ Dziś polecamy: ${title(w, it)}${a.note ? ` · „${a.note}”` : ""}`;
    }
    case "hours.set": {
      const names = [...new Set(a.days)].map((d) => DAYS[d]).join(", ");
      if (a.closed) return `🕒 ${names}: nieczynne (na stałe, co tydzień)`;
      const lines = [...new Set(a.days)].map((d) => {
        const cur = w.settings.hours.find((h) => h.day === d);
        const open = a.open ?? (cur && !cur.closed ? cur.open : undefined);
        const close = a.close ?? (cur && !cur.closed ? cur.close : undefined);
        if (!open || !close) throw new Error(`${DAYS[d]}: podaj godzinę otwarcia i zamknięcia.`);
        return { d, text: `${open}–${close}`, was: cur ? (cur.closed ? "nieczynne" : `${cur.open}–${cur.close}`) : "—" };
      });
      const sameNew = lines.every((l) => l.text === lines[0].text);
      const sameOld = lines.every((l) => l.was === lines[0].was);
      if (lines.every((l) => l.text === l.was)) throw new Error(`${names}: godziny są już takie (${lines[0].text}).`);
      return sameNew && sameOld ? `🕒 ${names}: ${lines[0].was} → ${lines[0].text}` : `🕒 ${lines.map((l) => `${DAYS[l.d]} ${l.was} → ${l.text}`).join("; ")}`;
    }
    case "special.add": {
      if (a.date < local().date) throw new Error(`${a.date} już minął.`);
      const base = hoursOn({ hours: w.settings.hours, specialDays: [] }, a.date);
      const what = a.closed ? "nieczynne" : a.open || a.close ? `${a.open ?? base.open}–${a.close ?? base.close}` : "godziny bez zmian";
      if (!a.closed && !a.open && !a.close && !a.note) throw new Error(`Co ma być inaczej ${a.date}? (zamknięte, inne godziny albo dopisek)`);
      return `📅 ${longDate(a.date, "pl", { weekday: "long", day: "numeric", month: "long" })}: ${what}${a.note ? ` — „${a.note}”` : ""} (zwykle ${base.closed ? "nieczynne" : `${base.open}–${base.close}`})`;
    }
    case "special.remove": {
      if (!w.settings.specialDays.some((d) => d.date === a.date)) throw new Error(`Na ${a.date} nie ma zapisanego dnia specjalnego.`);
      return `📅 ${longDate(a.date, "pl", { weekday: "long", day: "numeric", month: "long" })}: usuń wyjątek, wracają zwykłe godziny`;
    }
    case "notice.set":
      return `📣 Baner na każdej stronie${a.tone === "warn" ? " (ważny)" : ""}: „${a.text}”${a.until ? ` — ${untilText(untilIso(a.until))}` : ""} (+ angielski i włoski)`;
    case "notice.clear":
      return w.settings.notice.active ? `📣 Zdejmij baner „${short(pl(w.settings.notice.text), 80)}”` : "📣 Zdejmij baner ze strony";
    case "delivery.pause":
      return `⏸ Wstrzymaj dostawy${a.note ? ` — „${a.note}”` : ""}`;
    case "delivery.resume":
      return "▶️ Wznów dostawy";
    case "delivery.delay":
      return a.minutes ? `⏱ Dostawy i odbiory: +${Math.round(a.minutes)} min do obiecywanego czasu (było +${w.settings.delivery.delayMin})` : "⏱ Dostawy i odbiory: bez dodatkowego czasu";
    case "reservations.toggle":
      return a.enabled ? "📅 Rezerwacje online: włącz" : "📅 Rezerwacje online: wyłącz";
    case "text.set": {
      const hit = findText(w, a);
      return `📝 Tekst na stronie (${hit.key}): „${short(hit.current, 120)}” → „${short(a.text, 200)}” (+ angielski i włoski)`;
    }
    case "order.status": {
      const o = findOrder(w, a.code);
      const to = orderTarget(o, a.status);
      return `🧾 ${o.code} (${o.customer.name}, ${money(o.total)}): ${orderStatusLabel[o.status]} → ${orderStatusLabel[to]}${a.etaMin ? `, czas ${Math.round(a.etaMin)} min` : ""}${to === "cancelled" && o.customer.email ? " — klient dostanie e-mail" : ""}`;
    }
    case "order.list":
      return "🧾 Otwarte zamówienia";
    case "reservation.create": {
      if (a.date < local().date) throw new Error(`${a.date} już minął — na kiedy ma być rezerwacja?`);
      const tables = a.tables?.map((x) => findTable(w, x).label);
      return `📅 Nowa rezerwacja: ${dayName(a.date)}, ${a.time} · ${Math.round(a.guests)} os. · ${a.name}${a.phone ? `, tel. ${a.phone}` : " (bez telefonu)"}${tables?.length ? ` · stolik ${tables.join(", ")}` : ""}${a.occasion ? ` · ${a.occasion}` : ""}${a.note ? ` · „${a.note}”` : ""}`;
    }
    case "reservation.status": {
      const r = findReservation(w, a.code);
      return `📅 ${r.code} (${r.name}, ${dayName(r.date)} ${r.time}, ${r.guests} os.): ${reservationStatusLabel[r.status]} → ${reservationStatusLabel[a.status]}${a.status === "cancelled" && r.email ? " — gość dostanie e-mail" : ""}`;
    }
    case "reservation.list":
      return `📅 Rezerwacje: ${dayName(a.date ?? local().date)}`;
    case "table.live": {
      const tb = findTable(w, a.label);
      return `🪑 Stolik ${tb.label}: ${LIVE[a.live]}${a.minutes && a.live !== "free" ? ` (${Math.round(a.minutes)} min)` : ""}${a.note ? ` — ${a.note}` : ""}`;
    }
    case "review.publish": {
      const r = findReview(w, a.id);
      return `✅ Opublikuj opinię ${stars(r.rating)} — ${r.name}: „${short(r.text, 120)}”`;
    }
    case "review.hide": {
      const r = findReview(w, a.id);
      return `🙈 Ukryj opinię ${stars(r.rating)} — ${r.name}: „${short(r.text, 120)}”`;
    }
    case "review.reply": {
      const r = findReview(w, a.id);
      return `💬 Odpowiedź pod opinią ${stars(r.rating)} (${r.name}):\n„${short(a.text, 700)}”`;
    }
    case "mail.reply": {
      const m = findMail(w, a.id);
      const body = a.text || m.draft;
      if (!body) throw new Error(`Do wiadomości od ${senderName(m.from)} nie ma jeszcze treści odpowiedzi — podyktuj ją.`);
      return `✉️ E-mail do ${senderName(m.from)} (temat: ${short(m.subject, 80) || "bez tematu"}):\n„${short(body, 900)}”`;
    }
    case "mail.ignore": {
      const m = findMail(w, a.id);
      return `🗄 Bez odpowiedzi: ${senderName(m.from)} — „${short(m.subject, 80)}”`;
    }
    case "undo":
      return "↩️ Cofnij ostatnią zmianę";
  }
}

/* ───────────────────────── what the model reads ───────────────────────── */

function dataFull(w: World): string {
  const now = local();
  const s = w.settings;
  const stats = dayStats(w, now.date);
  const state = openState(s);
  const itemLine = (i: MenuItem) =>
    [
      i.id,
      pl(i.name),
      i.variants?.length ? i.variants.map((v) => `${v.id}=${pl(v.label)} ${bare(v.price)}`).join(", ") : bare(i.price),
      [!i.available ? "OFF" : "", i.featured ? "★" : "", !i.orderable ? "no-online" : "", i.size ?? "", ...(i.tags ?? [])].filter(Boolean).join(" "),
      short(pl(i.description), 70),
    ].join(" | ");
  const menu = [...w.categories]
    .sort(byOrder)
    .map((c) => `# ${c.id} — ${pl(c.name)}${c.hidden ? " (HIDDEN)" : ""}\n${w.items.filter((i) => i.categoryId === c.id).sort(byOrder).map(itemLine).join("\n")}`)
    .join("\n");
  const dates = Array.from({ length: 10 }, (_, i) => {
    const d = addDays(now.date, i);
    return `${d} ${DAYS[weekdayOf(d)]}${i === 0 ? " (dziś)" : i === 1 ? " (jutro)" : ""}`;
  }).join("; ");
  const week = [1, 2, 3, 4, 5, 6, 0]
    .map((d) => {
      const h = s.hours.find((x) => x.day === d);
      return `${d} ${DAYS[d]} ${!h || h.closed ? "closed" : `${h.open}–${h.close}`}`;
    })
    .join("; ");
  const special = s.specialDays
    .filter((d) => d.date >= now.date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => `${d.date} ${d.closed ? "closed" : d.open || d.close ? `${d.open ?? "?"}–${d.close ?? "?"}` : "usual hours"}${d.note ? ` "${pl(d.note)}"` : ""}`)
    .join("; ");
  const res = (r: Reservation) => `${r.code} | ${r.date} ${r.time} | ${r.guests} os. | ${r.name} | ${r.status}${r.tableIds.length ? ` | table ${tableLabels(r.tableIds, w.tables)}` : ""}${r.phone ? ` | ${r.phone}` : ""}${r.occasion ? ` | ${r.occasion}` : ""}${r.note ? ` | "${short(r.note, 60)}"` : ""}`;
  const upcoming = w.reservations.filter((r) => r.date > addDays(now.date, 1) && r.status !== "cancelled").sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const busy = w.tables.filter((x) => x.live !== "free");
  const recent = [...w.reviews].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  const mails = w.mails
    .filter((m) => m.direction === "in")
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);
  const texts = siteTexts(w).filter(([k]) => /^(tagline$|about$|home\.|common\.footer\.)/.test(k));
  let textKeys = "";
  for (const [k, v] of texts) {
    const line = `${k} = "${short(v, 60)}"\n`;
    if (textKeys.length + line.length > 2400) break;
    textKeys += line;
  }
  return `NOW: ${DAYS[now.weekday]} ${now.date} ${now.time} (Europe/Warsaw) — ${state.open ? `open until ${state.until}` : "closed now"}
DATES: ${dates}
HOURS (day number, name, hours): ${week}
SPECIAL DAYS: ${special || "none"}
NOTICE BANNER: ${s.notice.active ? `ON "${pl(s.notice.text)}" (${s.notice.tone}${s.notice.until ? `, until ${whenText(s.notice.until)}` : ""})` : "off"}
DELIVERY: ${s.delivery.enabled ? (s.delivery.paused ? `PAUSED${s.delivery.pauseNote ? ` "${pl(s.delivery.pauseNote)}"` : ""}` : "running") : "disabled"} · extra delay ${s.delivery.delayMin} min · kitchen ${s.delivery.prepMin} min · last order ${s.delivery.lastOrderTime} · zones: ${s.delivery.zones.map((z) => `${z.name} ${bare(z.fee)} zł`).join(", ")}
PICKUP: ${s.pickup.enabled ? `on, ${s.pickup.prepMin} min` : "off"}
ONLINE RESERVATIONS: ${s.reservations.enabled ? "on" : "OFF"} · up to ${s.reservations.maxGuests} people · visit ${s.reservations.durationMin} min · ${s.reservations.autoConfirm ? "confirmed automatically" : "each one waits for confirmation"}
DISH OF THE DAY: ${s.daily.mode}${stats.pick ? ` → ${stats.pick.id} (${pl(stats.pick.name)})` : ""}

MENU (id | name | price zł, or variant id=label price | flags: OFF = switched off, ★ = may be dish of the day, no-online | description)
${menu}

ORDERS TODAY: ${stats.orders.count} · revenue ${money(stats.orders.revenue)} · average ${money(stats.orders.average)} · delivery ${stats.orders.delivery}, pickup ${stats.orders.pickup} · cancelled ${stats.orders.cancelled}
OPEN ORDERS (code | status | type | total | customer | promised | lines):
${stats.orders.open.map((o) => `${o.code} | ${o.status} | ${o.type} | ${money(o.total)} | ${o.customer.name} ${o.customer.phone} | ${o.promisedAt ? clock(o.promisedAt) : "-"} | ${o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}`).join("\n") || "(none)"}

RESERVATIONS TODAY (${stats.reservations.today.length}, ${stats.reservations.guests} guests):
${stats.reservations.today.map(res).join("\n") || "(none)"}
TOMORROW (${stats.reservations.tomorrow.length}):
${stats.reservations.tomorrow.map(res).join("\n") || "(none)"}
LATER (${upcoming.length}): ${upcoming.slice(0, 12).map((r) => `${r.code} ${r.date} ${r.time} ${r.guests} os. ${r.name} ${r.status}`).join("; ") || "-"}
TABLES (label(seats)): ${w.tables.filter((x) => x.active).map((x) => `${x.label}(${x.seats})`).join(" ")} · not free now: ${busy.map((x) => `${x.label} ${x.live}${x.liveUntil ? ` until ${clock(x.liveUntil)}` : ""}${x.liveNote ? ` (${x.liveNote})` : ""}`).join(", ") || "none"}

REVIEWS (id | stars | name | status | answered | text) — ${stats.reviews.pending.length} waiting for a decision:
${recent.map((r) => `${refOf(r.id)} | ${r.rating}★ | ${r.name} | ${r.status} | ${r.reply ? "answered" : "no answer"} | lang ${r.locale} | "${short(r.text, 200)}"`).join("\n") || "(none)"}

MAILS (id | from | subject | status | category | summary | draft) — ${stats.mails.waiting.length} waiting:
${mails.map((m) => `${refOf(m.id)} | ${m.from} | ${short(m.subject, 60)} | ${m.status} | ${m.category ?? "-"} | ${short(m.summary ?? m.text, 160)} | ${m.draft ? "draft ready" : "no draft"}`).join("\n") || "(none)"}

TIPS: today ${money(stats.tips.today)} · collected and not yet paid out to the team ${money(stats.tips.unpaid)}
${textKeys ? `\nTEXT KEYS (some of the site's texts):\n${textKeys}` : ""}`;
}

function dataCompact(w: World): string {
  const now = local();
  const stats = dayStats(w, now.date);
  const menu = [...w.items].sort(byOrder).map((i) => `${i.id}=${pl(i.name)} ${i.variants?.length ? i.variants.map((v) => bare(v.price)).join("/") : bare(i.price)}${i.available ? "" : " OFF"}`);
  return short(
    `NOW ${DAYS[now.weekday]} ${now.date} ${now.time}. ORDERS today ${stats.orders.count}, ${money(stats.orders.revenue)}; open: ${stats.orders.open.map((o) => `${o.code} ${o.status}`).join(", ") || "none"}. RESERVATIONS today: ${stats.reservations.today.map((r) => `${r.code} ${r.time} ${r.guests}os ${r.name} ${r.status}`).join("; ") || "none"}. Waiting: ${stats.reviews.pending.length} reviews, ${stats.mails.waiting.length} mails.
MENU id=name price (a/b variants): ${menu.join("; ")}`,
    2900,
  );
}

function system(data: string, opts: { photo: boolean; plan?: string }): string {
  return `You are the assistant of Restauracja Zamkowa (pizza, pasta, burgers; Skoczów, Poland). The owner talks to you on Telegram in Polish, often by voice — the text is a transcript, so expect small mistakes in dish names and numbers written as words.
Answer ONLY with JSON: {"reply":"…","actions":[…]}

RULES
- "reply": always Polish, short and concrete, like a capable manager. Plain text, no markdown.
- A question ("ile dziś zamówień?", "kto ma rezerwację na 19?", "co jest wyłączone?") → answer in "reply" with exact numbers and names from DATA; "actions": [].
- A change → put it in "actions". You never apply anything yourself: the system shows the owner a plan with ✅ / ✏️ / ❌ (or applies simple operations at once) and reports the result. So never say it is done and never ask "czy potwierdzasz?" — "reply" is one short sentence naming what will change.
- Use ids from DATA. When a dish is named loosely ("margerita", "ta z gruszką"), pick the closest id and say its real name in "reply" so a mistake is visible. If two dishes fit equally, or something essential is missing (which size? what price? which day?), ask in "reply" with "actions": [].
- Do only what was said. An ingredient ran out ("skończyła się burrata") → actions only for dishes the owner named; in "reply" list the other dishes that contain it and ask whether to switch them off too.
- Prices in złoty as numbers (34 or 34.5). Dates YYYY-MM-DD copied from DATES — never compute weekdays yourself. Times HH:mm, 24-hour.
- Texts you write (names, descriptions, notices, notes) are Polish; the system translates them into English and Italian.
- Several changes = several actions. The plan from your previous answer is ${opts.plan ?? "not relevant"}.${opts.photo ? '\n- A PHOTO IS ATTACHED to this message: it is a dish photo → {"type":"item.photo","id":"…"}. If the text does not say which dish, ask which one ("actions": []).' : ""}

ACTIONS
Menu:
{"type":"item.price","id":"…","price"?:34,"variants"?:[{"id":"a","price":34},{"id":"b","price":50}],"delta"?:2}  A dish with variants (sizes, portions) needs "variants" with the variant ids from DATA. "delta" moves every price of that dish by so many zł ("wszystkie pizze 2 zł w górę" → one action per pizza with "delta":2).
{"type":"item.available","id":"…","available":false}  false = chwilowo niedostępne ("skończyło się", "nie ma dziś"); true = back on sale.
{"type":"item.update","id":"…","set":{"name"?,"description"?,"tags"?:["bestseller"|"new"|"regional"|"vegetarian"|"vegan"|"spicy"|"kids"|"gluten_free"],"featured"?:bool,"orderable"?:bool,"size"?,"categoryId"?,"allergens"?:[1-14],"packaging"?:zł}}  "tags" is the complete new list; featured = may be drawn as dish of the day; orderable = can be ordered online.
{"type":"item.create","categoryId":"…","name":"…","description"?:"…","price"?:45,"variants"?:[{"label":"ø 30 cm","price":45},{"label":"ø 40 cm","price":62}],"size"?,"tags"?,"orderable"?,"featured"?}
{"type":"item.remove","id":"…"}  only when the dish should disappear for good; "nie ma dziś" is item.available.
{"type":"category.update","id":"…","set":{"name"?,"note"?,"hidden"?:bool}}
{"type":"daily.set","itemId"?:"…","mode"?:"auto","note"?:"…"}  today's recommended dish: an id = the owner's choice; "mode":"auto" = back to the daily rotation.
Site:
{"type":"hours.set","days":[1,2],"open"?:"10:00","close"?:"23:00","closed"?:true}  the regular weekly hours (0 = Sunday … 6 = Saturday) — only for a permanent change.
{"type":"special.add","date":"YYYY-MM-DD","closed"?:true,"open"?,"close"?,"note"?:"…"}  one date closed or with other hours ("w Wigilię zamknięte", "jutro tylko do 18").
{"type":"special.remove","date":"YYYY-MM-DD"}
{"type":"notice.set","text":"…","tone"?:"info"|"warn","until"?:"HH:mm" or "YYYY-MM-DD HH:mm"}  banner on every page ("kuchnia dziś do 20:00", "czas oczekiwania 60 minut").
{"type":"notice.clear"}
{"type":"delivery.pause","note"?:"…"}  {"type":"delivery.resume"}  {"type":"delivery.delay","minutes":20}  delay = extra minutes added to every promised time when the kitchen is busy; 0 = normal again.
{"type":"reservations.toggle","enabled":false}  online booking on / off.
{"type":"text.set","key"?:"…","find"?:"a few words of the current text","text":"the new text"}  a text of the website: "key" when it is listed in TEXT KEYS, otherwise "find".
Orders, tables, reservations:
{"type":"order.status","code":"Z-318","status":"accepted"|"preparing"|"ready"|"on_the_way"|"delivered"|"cancelled","etaMin"?:45}  "przyjmij Z-318 na 45 minut", "318 gotowe", "wyjechało", "dostarczone" / "odebrane" (both = delivered).
{"type":"order.list"}  "pokaż zamówienia".
{"type":"table.live","label":"5","live":"free"|"occupied"|"blocked","minutes"?:90,"note"?:"…"}
{"type":"reservation.create","date":"YYYY-MM-DD","time":"HH:mm","guests":4,"name":"…","phone"?:"…","email"?,"note"?,"occasion"?,"tables"?:["5"],"source"?:"phone"}  a booking the owner dictates ("source":"phone" when the guest called). Date, hour, number of people or name missing → ask.
{"type":"reservation.status","code":"ZK-4821","status":"confirmed"|"seated"|"completed"|"no_show"|"cancelled"}
{"type":"reservation.list","date"?:"YYYY-MM-DD"}  "pokaż rezerwacje na jutro".
Reviews and e-mail (ids from DATA):
{"type":"review.publish","id":"…"}  {"type":"review.hide","id":"…"}
{"type":"review.reply","id":"…","text":"…"}  the public answer under a review. Asked to answer nicely ("odpowiedz ładnie na tę opinię") → write 1–3 warm, specific sentences in the language of the review, no signature; otherwise keep the owner's words.
{"type":"mail.reply","id":"…","text"?:"…"}  without "text" the prepared draft is sent; "text" = the complete answer in the sender's language, signed "Zespół Zamkowej".
{"type":"mail.ignore","id":"…"}
{"type":"undo"}  "cofnij" — reverts the last applied change.

EXAMPLES
"Margherita trzydziestka na 34, czterdziestka na 50" → {"reply":"Zmieniam ceny pizzy Margharita.","actions":[{"type":"item.price","id":"pizza-margherita","variants":[{"id":"a","price":34},{"id":"b","price":50}]}]}
"Nie ma dziś carbonary" → {"reply":"Wyłączam makaron Carbonara.","actions":[{"type":"item.available","id":"makaron-carbonara","available":false}]}
"Jutro zamykamy o 18, mamy imprezę" → {"reply":"Jutro otwarte tylko do 18:00.","actions":[{"type":"special.add","date":"<tomorrow from DATES>","close":"18:00","note":"Impreza zamknięta — zapraszamy do 18:00"}]}
"Ile dziś zamówień?" → {"reply":"Dziś 12 zamówień na 1 045 zł, 2 jeszcze w kuchni.","actions":[]}

DATA
${data}`;
}

/** The same rules in ~2k characters for the keyless model (it refuses long prompts). */
function systemCompact(data: string, photo: boolean): string {
  return `Assistant of Restauracja Zamkowa (Skoczów). The owner writes / dictates in Polish. Reply ONLY JSON {"reply":"…","actions":[…]}. reply: Polish, short. Questions → answer from DATA, actions []. Changes → actions (the system asks ✅ itself; never say it is done). Unclear → ask, actions []. Ids from DATA; prices in zł; dates YYYY-MM-DD; times HH:mm.
Actions: item.price{id,price | variants:[{id:"a",price}] | delta} · item.available{id,available} · item.update{id,set:{name,description,tags,featured,orderable,size}} · item.create{categoryId,name,description,price | variants:[{label,price}]} · item.remove{id} · ${photo ? "item.photo{id} (a photo is attached) · " : ""}daily.set{itemId | mode:"auto"} · hours.set{days:[0-6, 0=Sunday],open,close,closed} · special.add{date,closed,open,close,note} · special.remove{date} · notice.set{text,tone:info|warn,until} · notice.clear{} · delivery.pause{note} · delivery.resume{} · delivery.delay{minutes} · reservations.toggle{enabled} · text.set{find,text} · order.status{code,status:accepted|preparing|ready|on_the_way|delivered|cancelled,etaMin} · order.list{} · table.live{label,live:free|occupied|blocked,minutes} · reservation.create{date,time,guests,name,phone} · reservation.status{code,status:confirmed|seated|completed|no_show|cancelled} · reservation.list{date} · review.publish{id} · review.hide{id} · review.reply{id,text} · mail.reply{id,text} · mail.ignore{id} · undo{}. Every action has "type".
Example: "Nie ma dziś carbonary" → {"reply":"Wyłączam makaron Carbonara.","actions":[{"type":"item.available","id":"makaron-carbonara","available":false}]}
DATA
${data}`;
}

/* ───────────────────────── conversation memory ───────────────────────── */

type Memory = { msgs: ChatMsg[]; plan?: "waiting" | "applied" | "cancelled" | "correcting"; at: number };
const memoryKey = (chat: string) => `bot:history:${chat}`;
const PLAN_STATE: Record<NonNullable<Memory["plan"]>, string> = {
  waiting: "still waiting for the owner's ✅ (not applied)",
  applied: "APPLIED",
  cancelled: "CANCELLED by the owner (nothing changed)",
  correcting: "being corrected: the owner pressed ✏️ and this message says what to change — answer with the complete corrected set of actions",
};

async function memory(chat: string): Promise<Memory> {
  const m = await kv.get<Memory>(memoryKey(chat)).catch(() => null);
  // a conversation older than two hours is a new conversation
  return m && Date.now() - m.at < 2 * 3600_000 ? m : { msgs: [], at: Date.now() };
}

/** Remember one exchange (the model sees its own earlier answers in the same JSON shape it must produce). */
export async function remember(chat: string | number, user: string, reply: string, actions: Action[], plan?: Memory["plan"]) {
  const m = await memory(String(chat));
  const msgs: ChatMsg[] = [...m.msgs, { role: "user" as const, content: user }, { role: "assistant" as const, content: JSON.stringify({ reply, actions }) }].slice(-8);
  await kv.set(memoryKey(String(chat)), { msgs, plan, at: Date.now() } satisfies Memory).catch(() => {});
}

/** What became of the last plan (the next answer depends on it: "tak", "jednak nie", a correction). */
export async function notePlan(chat: string | number, plan: NonNullable<Memory["plan"]>) {
  const m = await memory(String(chat));
  if (m.msgs.length) await kv.set(memoryKey(String(chat)), { ...m, plan, at: Date.now() } satisfies Memory).catch(() => {});
}

/* ───────────────────────── understanding ───────────────────────── */

export type Thought = { reply: string; actions: Action[]; rejected: string[]; by: string };

/** Is a real AI key configured (anything better than the keyless last resort)? */
export const hasAiKey = () => aiProviders().some((p) => p !== "pollinations");

/** Turn a raw `{ reply, actions }` object (from the model, or hand-written in the dev simulator) into a Thought. */
export function interpret(raw: unknown, by = "json"): Thought {
  const o = (raw && typeof raw === "object" ? raw : {}) as { reply?: unknown; actions?: unknown };
  return { reply: typeof o.reply === "string" ? o.reply.trim() : "", ...parseActions(o.actions), by };
}

/** The messages one question becomes: the full conversation, and a short one for small models. */
export async function promptFor(text: string, chat: string | number, opts: { photo?: boolean } = {}): Promise<{ messages: ChatMsg[]; compact: ChatMsg[] }> {
  const [w, m] = await Promise.all([world(), memory(String(chat))]);
  const user: ChatMsg = { role: "user", content: opts.photo ? `[ZDJĘCIE W ZAŁĄCZNIKU] ${text}` : text };
  return {
    messages: [{ role: "system", content: system(dataFull(w), { photo: Boolean(opts.photo), plan: m.plan ? PLAN_STATE[m.plan] : undefined }) }, ...m.msgs.slice(-6), user],
    compact: [{ role: "system", content: systemCompact(dataCompact(w), Boolean(opts.photo)) }, ...m.msgs.slice(-2), user],
  };
}

/** Ask the model what the owner wants. Throws when no AI answers (the caller says so and suggests retrying). */
export async function think(text: string, chat: string | number, opts: { photo?: boolean } = {}): Promise<Thought> {
  const { messages, compact } = await promptFor(text, chat, opts);
  const out = await askJson<{ reply?: unknown; actions?: unknown }>(messages, { maxTokens: 2500, compact });
  return interpret(out, out._by);
}

export type Proposal = {
  reply: string;
  /** one line per action that can be carried out */
  lines: string[];
  /** what could not be understood or carried out (shown to the owner, never applied) */
  problems: string[];
  actions: Action[];
  /** every action is a harmless operation → apply without the ✅ step */
  instant: boolean;
  by: string;
};

/** Check a Thought against the data: valid actions with their plan lines, the rest as problems. */
export async function propose(thought: Thought, given?: World): Promise<Proposal> {
  const w = given ?? (await world());
  const lines: string[] = [];
  const actions: Action[] = [];
  const problems = [...thought.rejected];
  for (const a of thought.actions) {
    try {
      lines.push(describe(a, w));
      actions.push(a);
    } catch (e) {
      problems.push((e as Error).message);
    }
  }
  return { reply: thought.reply, lines, problems, actions, instant: actions.length > 0 && actions.every(isInstant), by: thought.by };
}

/* ───────────────────────── plans waiting for ✅ ───────────────────────── */

export type Plan = { id: string; chat: string; actions: Action[]; lines: string[]; reply: string; photo?: string; at: number };

export async function savePlan(p: Omit<Plan, "id" | "at">): Promise<Plan> {
  const plan: Plan = { ...p, id: newId(), at: Date.now() };
  await kv.set(`bot:plan:${plan.id}`, plan);
  return plan;
}

/** Take a plan out of the waiting room (null when it is gone or older than 24 h). */
export async function takePlan(id: string): Promise<Plan | null> {
  const plan = await kv.get<Plan>(`bot:plan:${id}`);
  if (!plan) return null;
  await kv.del(`bot:plan:${id}`);
  return Date.now() - plan.at < 24 * 3600_000 ? plan : null;
}

/* ───────────────────────── applying ───────────────────────── */

type Snapshot = {
  id: string;
  at: number;
  lines: string[];
  /** documents as they were (null = did not exist → undo removes it) */
  docs: { c: CollectionName; id: string; before: unknown }[];
  /** top-level settings keys as they were */
  settings: Partial<Settings>;
  /** how many actions of that change cannot be taken back (statuses, sent mails) */
  rest?: number;
};
/** what undo() does not revert: guests and the kitchen have already been told */
const KEPT = new Set<Action["type"]>(["order.status", "order.list", "reservation.create", "reservation.status", "reservation.list", "mail.reply", "undo"]);
const undoKey = (chat: string) => `bot:undo:${chat}`;

export type Done = {
  /** results and warnings to show under the plan (lists, new codes, "translation failed"…) */
  notes: string[];
  /** actions that failed (their reason is in `notes`) */
  failed: number;
  /** set when something can be taken back with undo() */
  undoId?: string;
};

/** Translate Polish texts into the three languages; when no AI answers, show Polish everywhere and say so. */
async function translate(texts: Record<string, string>, notes: string[]): Promise<Record<string, L10n>> {
  const wanted = Object.fromEntries(Object.entries(texts).filter(([, v]) => v.trim()));
  if (!Object.keys(wanted).length) return {};
  try {
    return await translateAll(wanted, "pl");
  } catch {
    const warn = "⚠️ Tłumaczenie teraz nie zadziałało — po angielsku i włosku widać na razie polski tekst. Powtórz zmianę później albo popraw w panelu.";
    if (!notes.includes(warn)) notes.push(warn);
    return Object.fromEntries(Object.entries(wanted).map(([k, v]) => [k, same(v)]));
  }
}

const slug = (s: string) => norm(s).replace(/ /g, "-").slice(0, 48) || "danie";

/**
 * Apply actions in order. Each one stands alone: a failure is reported in `notes` and the rest goes
 * on. What was touched is kept for undo() for 24 hours (per chat, the last change only).
 */
export async function execute(actions: Action[], ctx: { chat: string | number; by?: string; photo?: string; lines?: string[] }): Promise<Done> {
  const chat = String(ctx.chat);
  const by = ctx.by ?? "telegram";
  if (actions.some((a) => a.type === "undo")) return { notes: [await undo(chat)], failed: 0 };

  const w = await world();
  const notes: string[] = [];
  const aligned = ctx.lines?.length === actions.length;
  const snap: Snapshot = {
    id: newId(),
    at: Date.now(),
    lines: (ctx.lines ?? []).filter((_, i) => !aligned || !KEPT.has(actions[i].type)),
    docs: [],
    settings: {},
    rest: actions.filter((a) => KEPT.has(a.type) && a.type !== "order.list" && a.type !== "reservation.list" && a.type !== "undo").length,
  };
  const now = () => new Date().toISOString();

  const keep = <K extends CollectionName>(c: K, id: string, doc: Collections[K] | undefined) => {
    if (!snap.docs.some((d) => d.c === c && d.id === id)) snap.docs.push({ c, id, before: doc ? structuredClone(doc) : null });
  };
  /** change one dish (snapshot first) and keep our copy of the menu in step */
  const editItem = async (it: MenuItem, fn: (d: MenuItem) => void): Promise<MenuItem> => {
    keep("items", it.id, it);
    const saved = await db.update("items", it.id, (d) => {
      fn(d);
      d.updatedAt = now();
    });
    if (!saved) throw new Error(`„${pl(it.name)}” zniknęło z menu w międzyczasie.`);
    w.items = w.items.map((x) => (x.id === saved.id ? saved : x));
    return saved;
  };
  /** change the settings (snapshot of the touched top-level keys first) */
  const editSettings = async (keys: (keyof Settings)[], fn: (s: Settings) => void) => {
    for (const k of keys) if (!(k in snap.settings)) Object.assign(snap.settings, { [k]: structuredClone(w.settings[k]) });
    w.settings = await db.updateSettings(fn);
  };
  const posItem = (it: MenuItem) => ({ id: it.id, name: pl(it.name), categoryId: it.categoryId, price: it.price, variants: it.variants?.map((v) => ({ id: v.id, label: pl(v.label), price: v.price })), available: it.available });
  const plain = (line: string) => line.replace(/^\S+\s/, "");

  const apply = async (a: Action): Promise<void> => {
    switch (a.type) {
      case "item.price": {
        const it = findItem(w, a.id);
        const plan = pricePlan(it, a);
        const saved = await editItem(it, (d) => {
          if (plan.variants && d.variants?.length) {
            for (const v of d.variants) if (plan.variants.has(v.id)) v.price = plan.variants.get(v.id)!;
            d.price = Math.min(...d.variants.map((v) => v.price));
          } else if (plan.base !== undefined) d.price = plan.base;
        });
        await posQueue("menu.price", posItem(saved), `${title(w, saved)}: ${plan.text}`);
        return;
      }
      case "item.available": {
        const it = findItem(w, a.id);
        if (it.available === a.available) {
          notes.push(`ℹ️ ${title(w, it)} ${a.available ? "jest już w sprzedaży" : "jest już wyłączone"}.`);
          return;
        }
        const saved = await editItem(it, (d) => {
          d.available = a.available;
        });
        await posQueue("menu.availability", { id: saved.id, name: pl(saved.name), available: saved.available }, `${title(w, saved)}: ${saved.available ? "znowu w sprzedaży" : "chwilowo niedostępne"}`);
        return;
      }
      case "item.update": {
        const it = findItem(w, a.id);
        const line = plain(describe(a, w));
        const s = a.set;
        const category = s.categoryId !== undefined ? findCategory(w, s.categoryId) : undefined;
        const tr = await translate({ ...(s.name !== undefined ? { name: s.name } : {}), ...(s.description ? { description: s.description } : {}) }, notes);
        const saved = await editItem(it, (d) => {
          if (tr.name) d.name = tr.name;
          if (s.description !== undefined) d.description = tr.description ?? same("");
          if (s.tags) d.tags = s.tags;
          if (s.featured !== undefined) d.featured = s.featured;
          if (s.orderable !== undefined) d.orderable = s.orderable;
          if (s.size !== undefined) {
            if (s.size) d.size = s.size;
            else delete d.size;
          }
          if (category) d.categoryId = category.id;
          if (s.allergens) d.allergens = [...new Set(s.allergens.map(Math.round))].sort((x, y) => x - y);
          if (s.packaging !== undefined) d.packaging = gr(s.packaging);
        });
        if (s.name !== undefined || s.description !== undefined || category) await posQueue("menu.item", posItem(saved), line);
        return;
      }
      case "item.create": {
        const category = findCategory(w, a.categoryId);
        const line = plain(describe(a, w));
        let id = slug(a.name);
        if (!id.startsWith(category.id) && w.items.some((i) => i.id === id)) id = `${category.id}-${id}`;
        for (let n = 2; w.items.some((i) => i.id === id); n++) id = `${id.replace(/-\d+$/, "")}-${n}`;
        const tr = await translate({ name: a.name, ...(a.description ? { description: a.description } : {}), ...Object.fromEntries((a.variants ?? []).map((v, i) => [`v${i}`, v.label])) }, notes);
        const variants = a.variants?.map((v, i) => ({ id: "abcdef"[i], label: tr[`v${i}`] ?? same(v.label), price: gr(v.price) }));
        const item: MenuItem = {
          id,
          categoryId: category.id,
          name: tr.name ?? same(a.name),
          description: tr.description ?? same(a.description ?? ""),
          price: variants?.length ? Math.min(...variants.map((v) => v.price)) : gr(a.price ?? 0),
          ...(variants?.length ? { variants } : {}),
          ...(a.size ? { size: a.size } : {}),
          ...(a.tags?.length ? { tags: a.tags } : {}),
          available: true,
          orderable: a.orderable ?? true,
          ...(a.featured ? { featured: true } : {}),
          order: Math.max(0, ...w.items.map((i) => i.order)) + 1,
          updatedAt: now(),
        };
        if (!(item.price > 0)) throw new Error(`Ile ma kosztować „${a.name}”?`);
        keep("items", id, undefined);
        await db.save("items", item);
        w.items.push(item);
        await posQueue("menu.item", posItem(item), line);
        return;
      }
      case "item.remove": {
        const it = findItem(w, a.id);
        keep("items", it.id, it);
        await db.remove("items", it.id);
        w.items = w.items.filter((x) => x.id !== it.id);
        if (w.settings.daily.itemId === it.id) await editSettings(["daily"], (s) => void (s.daily = { mode: "auto" }));
        await posQueue("menu.item.removed", { id: it.id, name: pl(it.name) }, `Usunięte z menu: ${title(w, it)}`);
        return;
      }
      case "item.photo": {
        if (!ctx.photo) throw new Error("Nie mam zdjęcia do wstawienia — wyślij je jeszcze raz (jako zdjęcie).");
        const photo = ctx.photo;
        await editItem(findItem(w, a.id), (d) => {
          d.image = photo;
        });
        return;
      }
      case "category.update": {
        const c = findCategory(w, a.id);
        const tr = await translate({ ...(a.set.name !== undefined ? { name: a.set.name } : {}), ...(a.set.note ? { note: a.set.note } : {}) }, notes);
        keep("categories", c.id, c);
        await db.update("categories", c.id, (d) => {
          if (tr.name) d.name = tr.name;
          if (a.set.note !== undefined) {
            if (tr.note) d.note = tr.note;
            else delete d.note;
          }
          if (a.set.hidden !== undefined) d.hidden = a.set.hidden;
        });
        return;
      }
      case "daily.set": {
        const it = a.itemId !== undefined ? findItem(w, a.itemId) : undefined;
        const tr = await translate(a.note ? { note: a.note } : {}, notes);
        await editSettings(["daily"], (s) => {
          s.daily = it ? { mode: "manual", itemId: it.id, ...(tr.note ? { note: tr.note } : {}) } : { mode: a.mode ?? "auto", ...(tr.note ? { note: tr.note } : {}) };
        });
        return;
      }
      case "hours.set": {
        const line = plain(describe(a, w));
        await editSettings(["hours"], (s) => {
          for (const d of new Set(a.days)) {
            const dayNo = d as Settings["hours"][number]["day"];
            let h = s.hours.find((x) => x.day === dayNo);
            if (!h) {
              h = { day: dayNo, open: a.open ?? "10:00", close: a.close ?? "22:00" };
              s.hours.push(h);
            }
            if (a.closed) h.closed = true;
            else {
              if (a.open) h.open = a.open;
              if (a.close) h.close = a.close;
              delete h.closed;
            }
          }
        });
        await posQueue("hours.changed", { hours: w.settings.hours }, line);
        return;
      }
      case "special.add": {
        const line = plain(describe(a, w));
        const tr = await translate(a.note ? { note: a.note } : {}, notes);
        await editSettings(["specialDays"], (s) => {
          const entry = { date: a.date, ...(a.closed ? { closed: true } : {}), ...(!a.closed && a.open ? { open: a.open } : {}), ...(!a.closed && a.close ? { close: a.close } : {}), ...(tr.note ? { note: tr.note } : {}) };
          s.specialDays = [...s.specialDays.filter((d) => d.date !== a.date), entry].sort((x, y) => x.date.localeCompare(y.date));
        });
        await posQueue("hours.special", { specialDays: w.settings.specialDays }, line);
        return;
      }
      case "special.remove": {
        const line = plain(describe(a, w));
        await editSettings(["specialDays"], (s) => {
          s.specialDays = s.specialDays.filter((d) => d.date !== a.date);
        });
        await posQueue("hours.special", { specialDays: w.settings.specialDays }, line);
        return;
      }
      case "notice.set": {
        const until = a.until ? untilIso(a.until) : undefined;
        const tr = await translate({ text: a.text }, notes);
        await editSettings(["notice"], (s) => {
          s.notice = { active: true, text: tr.text ?? same(a.text), tone: a.tone ?? "info", ...(until ? { until } : {}) };
        });
        return;
      }
      case "notice.clear":
        await editSettings(["notice"], (s) => {
          s.notice.active = false;
          delete s.notice.until;
        });
        return;
      case "delivery.pause": {
        const tr = await translate(a.note ? { note: a.note } : {}, notes);
        await editSettings(["delivery"], (s) => {
          s.delivery.paused = true;
          if (tr.note) s.delivery.pauseNote = tr.note;
          else delete s.delivery.pauseNote;
        });
        return;
      }
      case "delivery.resume":
        await editSettings(["delivery"], (s) => {
          s.delivery.paused = false;
          delete s.delivery.pauseNote;
        });
        return;
      case "delivery.delay":
        await editSettings(["delivery"], (s) => {
          s.delivery.delayMin = Math.round(a.minutes);
        });
        return;
      case "reservations.toggle":
        await editSettings(["reservations"], (s) => {
          s.reservations.enabled = a.enabled;
        });
        return;
      case "text.set": {
        const hit = findText(w, a);
        const tr = await translate({ text: a.text }, notes);
        const value = tr.text ?? same(a.text);
        const key = hit.key;
        if (isSettingText(key))
          await editSettings([key], (s) => {
            s[key] = value;
          });
        else
          await editSettings(["texts"], (s) => {
            s.texts = { ...s.texts, [key]: value };
          });
        return;
      }
      case "order.status": {
        const o = findOrder(w, a.code);
        const to = orderTarget(o, a.status);
        const forward = isOpenOrder(o) && to !== "cancelled" && RANK[to] > RANK[o.status];
        const r = await setOrderStatus(o.id, to, { by, etaMin: a.etaMin ? Math.round(a.etaMin) : undefined, force: forward });
        if ("error" in r) throw new Error(r.error);
        w.orders = w.orders.map((x) => (x.id === r.id ? r : x));
        notes.push(`🧾 ${r.code}: ${orderStatusLabel[r.status]}${r.promisedAt && isOpenOrder(r) ? ` · na ok. ${clock(r.promisedAt)}` : ""}${r.status === "cancelled" && r.customer.email ? " · klient dostał e-mail" : ""}`);
        return;
      }
      case "order.list": {
        const open = w.orders.filter(isOpenOrder).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
        notes.push(open.length ? `🧾 Otwarte zamówienia (${open.length}):\n${open.map(orderLine).join("\n")}` : "🧾 Nie ma teraz otwartych zamówień.");
        return;
      }
      case "reservation.create": {
        const tableIds = a.tables?.map((x) => findTable(w, x).id);
        const r = await createReservation({
          date: a.date,
          time: a.time,
          guests: Math.round(a.guests),
          ...(tableIds?.length ? { tableIds } : {}),
          name: a.name,
          phone: a.phone ?? "",
          ...(a.email ? { email: a.email } : {}),
          ...(a.note ? { note: a.note } : {}),
          ...(a.occasion ? { occasion: a.occasion } : {}),
          locale: "pl",
          source: a.source ?? "telegram",
          status: "confirmed",
        });
        if ("error" in r) throw new Error(r.error);
        w.reservations.push(r);
        notes.push(`📅 Zapisane: ${r.code} · ${dayName(r.date)}, ${r.time} · ${r.guests} os.${r.tableIds.length ? ` · stolik ${tableLabels(r.tableIds, w.tables)}` : ""}`);
        return;
      }
      case "reservation.status": {
        const found = findReservation(w, a.code);
        const r = await setReservationStatus(found.id, a.status, by);
        if ("error" in r) throw new Error(r.error);
        w.reservations = w.reservations.map((x) => (x.id === r.id ? r : x));
        notes.push(`📅 ${r.code} (${r.name}, ${dayName(r.date)} ${r.time}): ${reservationStatusLabel[r.status]}${r.status === "cancelled" && r.email ? " · gość dostał e-mail" : ""}`);
        return;
      }
      case "reservation.list": {
        const date = a.date ?? local().date;
        const list = w.reservations.filter((r) => r.date === date && r.status !== "cancelled").sort((x, y) => x.time.localeCompare(y.time));
        notes.push(list.length ? `📅 Rezerwacje — ${dayName(date)} (${list.length}, ${list.reduce((n, r) => n + r.guests, 0)} os.):\n${list.map((r) => reservationLine(r, w.tables)).join("\n")}` : `📅 ${dayName(date)}: brak rezerwacji.`);
        return;
      }
      case "table.live": {
        const tb = findTable(w, a.label);
        keep("tables", tb.id, tb);
        const until = a.live !== "free" && a.minutes ? new Date(Date.now() + Math.round(a.minutes) * 60000).toISOString() : undefined;
        await db.update("tables", tb.id, (d) => {
          d.live = a.live;
          if (until) d.liveUntil = until;
          else delete d.liveUntil;
          if (a.live !== "free" && a.note) d.liveNote = a.note;
          else delete d.liveNote;
        });
        notes.push(`🪑 Stolik ${tb.label}: ${LIVE[a.live]}${until ? ` do ${clock(until)}` : ""}${a.live !== "free" && a.note ? ` — ${a.note}` : ""}`);
        return;
      }
      case "review.publish":
      case "review.hide": {
        const rv = findReview(w, a.id);
        keep("reviews", rv.id, rv);
        const r = await setReviewStatus(rv.id, a.type === "review.publish" ? "published" : "hidden");
        if ("error" in r) throw new Error(r.error);
        return;
      }
      case "review.reply": {
        const rv = findReview(w, a.id);
        keep("reviews", rv.id, rv);
        const r = await replyToReview(rv.id, a.text);
        if ("error" in r) throw new Error(r.error);
        if (r.status !== "published") notes.push("ℹ️ Ta opinia nie jest opublikowana, więc odpowiedzi na stronie jeszcze nie widać.");
        return;
      }
      case "mail.reply": {
        const m = findMail(w, a.id);
        const r = await sendReply(m.id, a.text);
        if ("error" in r) throw new Error(r.error);
        notes.push(r.status === "sent" ? `✉️ ${r.ok}` : `⚠️ ${r.ok}`);
        return;
      }
      case "mail.ignore": {
        const m = findMail(w, a.id);
        keep("mails", m.id, m);
        const r = await ignoreMail(m.id);
        if ("error" in r) throw new Error(r.error);
        return;
      }
      case "undo":
        return;
    }
  };

  let failed = 0;
  for (const a of actions) {
    try {
      await apply(a);
    } catch (e) {
      failed++;
      let what = a.type as string;
      try {
        what = describe(a, w).split("\n")[0].replace(/^\S+\s/, "");
      } catch {}
      notes.push(`⚠️ Nie zrobione — ${short(what, 80)}: ${(e as Error).message}`);
    }
  }
  const undoable = snap.docs.length > 0 || Object.keys(snap.settings).length > 0;
  if (undoable) await kv.set(undoKey(chat), snap);
  return { notes, failed, undoId: undoable ? snap.id : undefined };
}

/**
 * Put back what the last applied change of this chat touched (within 24 h). `id` (from the ↩️
 * button) makes sure an old button never reverts a newer change.
 */
export async function undo(chat: string | number, id?: string): Promise<string> {
  const key = undoKey(String(chat));
  const snap = await kv.get<Snapshot>(key);
  if (!snap || Date.now() - snap.at > 24 * 3600_000) return "Nie ma czego cofać — cofnąć mogę ostatnią zmianę z ostatnich 24 godzin.";
  if (id && snap.id !== id) return "Po tej zmianie była już nowsza — cofnąć mogę tylko ostatnią (/cofnij).";
  for (const d of snap.docs) {
    if (d.before) await db.save(d.c, d.before as Collections[CollectionName]);
    else await db.remove(d.c, d.id);
  }
  if (Object.keys(snap.settings).length) await db.updateSettings((s) => void Object.assign(s, snap.settings));
  await kv.del(key);
  // the till heard about the change: tell it about the way back too (one more ✅ there)
  const dishes = snap.docs.filter((d) => d.c === "items");
  if (dishes.length || snap.settings.hours || snap.settings.specialDays) {
    const s = await db.settings();
    for (const d of dishes) {
      const it = d.before as MenuItem | null;
      if (it) await posQueue("menu.item", { id: it.id, name: pl(it.name), categoryId: it.categoryId, price: it.price, variants: it.variants?.map((v) => ({ id: v.id, label: pl(v.label), price: v.price })), available: it.available }, `Cofnięta zmiana: ${pl(it.name)}`);
      else await posQueue("menu.item.removed", { id: d.id }, `Cofnięte dodanie dania (${d.id})`);
    }
    if (snap.settings.hours) await posQueue("hours.changed", { hours: s.hours }, "Cofnięta zmiana godzin otwarcia");
    if (snap.settings.specialDays) await posQueue("hours.special", { specialDays: s.specialDays }, "Cofnięta zmiana dni specjalnych");
  }
  const what = snap.lines.length ? `\n${snap.lines.map((l) => `• ${l.split("\n")[0]}`).join("\n")}` : "";
  return `↩️ Cofnięte (zmiana z ${clock(new Date(snap.at))}).${what}${snap.rest ? "\n\nStatusów zamówień i rezerwacji ani wysłanych e-maili nie cofam — zmień je osobno." : ""}`;
}
