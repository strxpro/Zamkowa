export const locales = ["pl", "en", "it"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "pl";

export const localeNames: Record<Locale, string> = { pl: "Polski", en: "English", it: "Italiano" };
/** BCP-47 tags for Intl (dates, prices). */
export const localeTags: Record<Locale, string> = { pl: "pl-PL", en: "en-GB", it: "it-IT" };

export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (locales as readonly string[]).includes(value);
}

/** Localized string map. Missing translations fall back to Polish, then English. */
export type L10n = Partial<Record<Locale, string>>;

export function t(value: L10n | string | undefined | null, locale: Locale): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  return value[locale] || value.pl || value.en || Object.values(value).find(Boolean) || "";
}

/** The same text in every language (seed data, names that are not translated). */
export const same = (text: string): L10n => ({ pl: text, en: text, it: text });

export function pickLocale(acceptLanguage: string | null): Locale;
export function pickLocale<F>(acceptLanguage: string | null, fallback: F): Locale | F;
export function pickLocale(acceptLanguage: string | null, fallback: unknown = defaultLocale) {
  if (!acceptLanguage) return fallback;
  const ranked = acceptLanguage
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { tag: tag.toLowerCase().slice(0, 2), q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  return (ranked.find((r) => isLocale(r.tag))?.tag as Locale | undefined) ?? fallback;
}

/** Country (ISO-3166 alpha-2, from the hosting edge) → site language. */
export function localeFromCountry(country: string | null | undefined): Locale | null {
  if (!country) return null;
  const c = country.toUpperCase();
  if (c === "PL") return "pl";
  if (c === "IT" || c === "SM" || c === "VA") return "it";
  return null;
}
