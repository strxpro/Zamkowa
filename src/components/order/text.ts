/** Tiny text helpers for client components (kept apart from lib/dict so the dictionaries are not bundled twice). */
import { localeTags, type Locale } from "@/lib/i18n";

/** "do {time}" + { time: "22:00" } → "do 22:00" */
export const fill = (template: string, vars: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));

/** 1076 m → "1,1" (km, one decimal, in the page's language) */
export const km = (metres: number, locale: Locale) => new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 1, minimumFractionDigits: metres < 10_000 ? 1 : 0 }).format(metres / 1000);
