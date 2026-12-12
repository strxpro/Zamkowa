/**
 * Site copy in three languages. One file per area, each exporting `{ pl, en, it }` with the same
 * shape. `getDict(locale)` returns the whole dictionary for a language; `settings.texts` (edited in
 * the panel or dictated to the Telegram bot) overrides single keys by dot path, e.g.
 * "home.hero.title" → { pl: "…", en: "…", it: "…" }.
 */
import type { L10n, Locale } from "../i18n";
import { common } from "./common";
import { driver } from "./driver";
import { home } from "./home";
import { menu } from "./menu";
import { order } from "./order";
import { reserve } from "./reserve";
import { reviews } from "./reviews";
import { time } from "./time";
import { tips } from "./tips";
import { track } from "./track";

export const dicts = { common, home, menu, order, reserve, reviews, tips, track, driver, time };
export type Dict = { [K in keyof typeof dicts]: (typeof dicts)[K]["pl"] };

export function getDict(locale: Locale, overrides?: Record<string, L10n>): Dict {
  const out = Object.fromEntries(Object.entries(dicts).map(([k, v]) => [k, v[locale]])) as Dict;
  if (!overrides || !Object.keys(overrides).length) return out;
  const copy = structuredClone(out) as Record<string, unknown>;
  for (const [path, value] of Object.entries(overrides)) {
    const text = value[locale] || value.pl;
    if (!text) continue;
    const keys = path.split(".");
    let node = copy as Record<string, unknown>;
    for (let i = 0; i < keys.length - 1 && node; i++) node = node[keys[i]] as Record<string, unknown>;
    const last = keys[keys.length - 1];
    if (node && typeof node[last] === "string") node[last] = text;
  }
  return copy as Dict;
}

export { fill } from "@/lib/fill";
