/**
 * The "Czy smakowało?" e-mail, the pure part: WHEN it goes out and HOW the food is named in it.
 * No I/O here (lib/followup.ts sends), so both can be checked with plain dates and plain lines.
 */
import type { Locale } from "./i18n";
import type { MenuCategory, MenuItem, OrderLine } from "./types";
import { addDays, fromMin, instant, local } from "./util";

/* ───────────────────────────── when ───────────────────────────── */

/** minutes of the restaurant's day (Europe/Warsaw) */
export const FOLLOWUP_RULE = {
  /** the plan: two hours after the food reached the guest */
  after: 120,
  /** never sooner than this after the delivery: nobody has finished eating before */
  atLeast: 30,
  /** a plan later than this is pulled back to it, so the mail is in before midnight */
  pullBackTo: 23 * 60 + 30,
  /** the latest a mail may still be planned for the same evening (the clock ticks every 10 minutes) */
  lastCall: 23 * 60 + 50,
  /** nights are quiet: what cannot leave before midnight waits for this hour */
  morning: 10 * 60,
} as const;

/**
 * When the follow-up of an order that reached the guest at `done` goes out.
 *
 *   planned  = done + 2 h
 *   if that is after 23:30 → 23:30, but never sooner than done + 30 min
 *   if that is still past 23:50 (the food came after 23:20) → 10:00 the next morning
 *   if that falls in the night (food after midnight)       → 10:00 that morning
 *
 *   21:00 → 23:00 · 22:10 → 23:30 · 23:10 → 23:40 · 23:40 → 10:00 next day · 00:20 → 10:00 same day
 */
export function followupDue(done: Date | string | number): Date {
  const r = FOLLOWUP_RULE;
  const { date, minutes } = local(done);
  let at = Math.max(minutes + r.atLeast, Math.min(minutes + r.after, r.pullBackTo));
  let day = date;
  if (at > r.lastCall) {
    day = addDays(date, 1);
    at = r.morning;
  } else if (at < r.morning) at = r.morning;
  return instant(day, fromMin(at));
}

/** No follow-up leaves between midnight and the morning hour, whatever was planned. */
export const quietHours = (now: Date | number = Date.now()) => local(now).minutes < FOLLOWUP_RULE.morning;

/* ───────────────────────────── what was ordered ───────────────────────────── */

type Gender = "f" | "m" | "n";
/** The noun of a category, for names that do not say what they are ("Z krewetkami" → "Makaron z krewetkami"). */
const NOUN: Record<string, { pl: string; en: string; it: string; g: Gender; /** every dish of it takes this gender in Polish */ all?: boolean; /** other words a name may start with ("Hamburger di manzo") */ alt?: string[] }> = {
  pizza: { pl: "pizza", en: "pizza", it: "pizza", g: "f", all: true },
  makarony: { pl: "makaron", en: "pasta", it: "pasta", g: "m" },
  burgery: { pl: "burger", en: "burger", it: "burger", g: "m", all: true, alt: ["hamburger"] },
  pitty: { pl: "pitta", en: "pita", it: "pita", g: "f" },
  salatki: { pl: "sałatka", en: "salad", it: "insalata", g: "f" },
};
/** a name that starts like this is a description, not a dish: the category's noun goes in front */
const LEADS: Record<Locale, RegExp> = {
  pl: /^(z|ze|w|we|na|al'?a|a'?la)\s/i,
  en: /^(with|in|alla?)\s/i,
  it: /^(al|alla|alle|allo|ai|agli|con|in)\s/i,
};

export type Dish = {
  /** as the guest reads it: "Margherita", "½ Margherita + ½ Hawaiian", "Makaron z krewetkami" */
  name: string;
  qty: number;
  /** grosze, what the line(s) cost: the bigger thing is named first */
  value: number;
  /** a pizza: Polish and Italian ask "pizza X" */
  pizza: boolean;
  /** Polish grammatical gender when it is certain (null: the question avoids it) */
  g: Gender | null;
  /** the name starts with a common noun ("Burger wołowy", "Makaron z krewetkami"): small letter inside a sentence */
  common: boolean;
};

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const low = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
/** "(sezonowa)", "(forest breeze)" and a drink's "0,5 l" are not part of a dish's name */
const bare = (s: string) =>
  s
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+\d+(?:[.,]\d+)?\s?(?:l|ml|cl|g|kg|cm)$/i, "")
    .trim();

/** One dish name in the guest's language, with the gender Polish needs, from today's menu (the order keeps a Polish snapshot). */
function dishOf(item: MenuItem | undefined, cats: Map<string, MenuCategory>, locale: Locale, fallback: string): Omit<Dish, "qty" | "value"> {
  if (!item) return { name: bare(fallback), pizza: false, g: null, common: false };
  const cat = cats.get(item.categoryId);
  const noun = cat ? (NOUN[cat.slug] ?? NOUN[cat.id]) : undefined;
  const name = bare(item.name[locale] || item.name.pl || fallback);
  const pizza = noun === NOUN.pizza;
  if (!noun) return { name, pizza, g: null, common: false };
  if (LEADS[locale].test(name)) return { name: `${cap(noun[locale])} ${low(name)}`, pizza, g: noun.g, common: true };
  const head = name.toLowerCase().split(" ")[0];
  const said = [noun[locale], ...(noun.alt ?? [])].some((w) => head === w.toLowerCase());
  return { name, pizza, g: said || noun.all ? noun.g : null, common: said };
}

/**
 * The order's lines as dishes, biggest first. A pizza ordered in two sizes is one dish; a
 * half-and-half is named as the site names it, "½ A + ½ B", in the guest's language.
 */
export function orderDishes(lines: Pick<OrderLine, "itemId" | "halfId" | "name" | "qty" | "unitPrice">[], items: MenuItem[], categories: MenuCategory[], locale: Locale): Dish[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const cats = new Map(categories.map((c) => [c.id, c]));
  const out = new Map<string, Dish>();
  for (const l of lines) {
    let dish: Omit<Dish, "qty" | "value">;
    if (l.halfId && l.halfId !== l.itemId) {
      const a = dishOf(byId.get(l.itemId), cats, locale, l.name);
      const b = dishOf(byId.get(l.halfId), cats, locale, "");
      dish = { name: byId.get(l.itemId) && byId.get(l.halfId) ? `½ ${a.name} + ½ ${b.name}` : bare(l.name), pizza: true, g: "f", common: false };
    } else dish = dishOf(byId.get(l.itemId), cats, locale, l.name);
    const key = dish.name.toLowerCase();
    const prev = out.get(key);
    out.set(key, prev ? { ...prev, qty: prev.qty + l.qty, value: prev.value + l.unitPrice * l.qty } : { ...dish, qty: l.qty, value: l.unitPrice * l.qty });
  }
  return [...out.values()].sort((a, b) => b.value - a.value || b.qty - a.qty || a.name.localeCompare(b.name));
}

/** Polish plural: 1 pozycja · 2–4 pozycje (but 12–14 pozycji) · 5+ pozycji */
export function plPlural(n: number, forms: [string, string, string]): string {
  if (n === 1) return forms[0];
  const d = n % 10;
  const h = n % 100;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? forms[1] : forms[2];
}

const AND: Record<Locale, string> = { pl: "i", en: "and", it: "e" };
/** "A", "A i B", "A, B i C" */
const join = (names: string[], locale: Locale) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${AND[locale]} ${names[names.length - 1]}`);

/** "…and four more": what is left when only the two biggest things are named */
function more(n: number, locale: Locale): string {
  if (locale === "en") return `${n} more`;
  if (locale === "it") return n === 1 ? "un'altra cosa" : `altre ${n} cose`;
  return `jeszcze ${n} ${plPlural(n, ["inna pozycja", "inne pozycje", "innych pozycji"])}`;
}

/**
 * The food, said the way a person says it: one dish, a short list ("Margherita, Hawaiian and Cola"),
 * or for a big order the two biggest things and how many more ("Margherita, Hawaiian i jeszcze
 * 4 inne pozycje"). Up to three dishes are all named; from four on only the first two.
 */
export function dishPhrase(dishes: Dish[], locale: Locale): string {
  const say = (d: Dish) => (d.common ? low(d.name) : d.name);
  if (dishes.length <= 3) return join(dishes.map(say), locale);
  return join([say(dishes[0]), say(dishes[1]), more(dishes.length - 2, locale)], locale);
}

/**
 * The question that is the mail's headline and subject.
 *   pl  "Jak smakowała pizza Margharita?" · "Jak smakował Burger wołowy?" · "Spaghetti Carbonara — smakowało?"
 *       "Margharita, Hawajska i Coca-Cola 0,5 l — smakowało?"
 *   en  "How did you like the Margherita?" · "How did you like the Margherita, Hawaiian and 4 more?"
 *   it  "Ti è piaciuta la pizza Margherita?" · "Margherita, Hawaiana e Coca-Cola: tutto buono?"
 * Polish verbs agree with the dish, so a single dish is asked about directly only when its
 * gender is certain; otherwise the impersonal "smakowało?" carries any name and any number.
 */
export function followupQuestion(dishes: Dish[], locale: Locale): string {
  const list = dishPhrase(dishes, locale);
  if (!dishes.length) return { pl: "Jak smakowało?", en: "How was your meal?", it: "Com'era tutto?" }[locale];
  const one = dishes.length === 1 ? dishes[0] : null;
  if (locale === "en") return `How did you like the ${list}?`;
  if (locale === "it") return one?.pizza ? `Ti è piaciuta la ${one.name.toLowerCase().startsWith("pizza") ? "" : "pizza "}${list}?` : `${cap(list)}: tutto buono?`;
  if (one?.pizza && !one.name.toLowerCase().startsWith("pizza")) return `Jak smakowała pizza ${list}?`;
  if (one?.g) return `Jak ${{ f: "smakowała", m: "smakował", n: "smakowało" }[one.g]} ${list}?`;
  return `${cap(list)} — smakowało?`;
}
