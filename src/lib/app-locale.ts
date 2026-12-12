import { cookies, headers } from "next/headers";
import { isLocale, pickLocale, type Locale } from "./i18n";

/**
 * Language of the app-like pages that live outside /pl /en /it (tracking, tips, booking links…):
 * `?lang=` wins, then an explicit hint (e.g. the language the order was placed in), then the
 * language picked on the site, then the phone's own language.
 */
export async function appLocale(query?: string | string[] | null, hint?: Locale | null): Promise<Locale> {
  const q = Array.isArray(query) ? query[0] : query;
  if (isLocale(q)) return q;
  if (hint) return hint;
  const saved = (await cookies()).get("zk_lang")?.value;
  if (isLocale(saved)) return saved;
  return pickLocale((await headers()).get("accept-language"));
}
