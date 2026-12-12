/** Small formatting helpers for the reviews and tips screens (safe on the server and in the browser). */
import { localeTags, type Locale } from "@/lib/i18n";
import { TZ } from "@/lib/util";

/** "Zostaw {amount}" + { amount: "10 zł" } → "Zostaw 10 zł" (same as lib/dict → fill, without pulling every dictionary into the browser). */
export const fill = (template: string, vars: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));

/**
 * Pick a plural form and fill in the number: plural(3, ["{n} opinia", "{n} opinie", "{n} opinii"], "pl") → "3 opinie".
 * `forms` = [one, few, many]; English and Italian simply repeat the plural in the last two slots.
 */
export function plural(n: number, forms: string[], locale: Locale): string {
  const rule = new Intl.PluralRules(localeTags[locale]).select(n);
  const form = rule === "one" ? forms[0] : rule === "few" ? forms[1] : forms[2];
  return fill(form ?? forms[forms.length - 1] ?? "", { n: n.toLocaleString(localeTags[locale]) });
}

/** "14 grudnia 2026" — the restaurant's calendar day of an ISO instant. */
export function dayOf(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(localeTags[locale], { day: "numeric", month: "long", year: "numeric", timeZone: TZ }).format(new Date(iso));
}

/** 4.2 → "4,2" (pl, it) / "4.2" (en): always one decimal, like a rating should read. */
export function score(value: number, locale: Locale): string {
  return value.toLocaleString(localeTags[locale], { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
