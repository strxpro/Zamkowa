import "server-only";
/** The site dictionary flattened to dot paths ("home.hero.title") — the keys `settings.texts` can override. */
import { dicts } from "@/lib/dict";

export type TextEntry = { key: string; pl: string; en: string; it: string };

function walk(node: unknown, path: string, out: Map<string, string>) {
  if (typeof node === "string") {
    out.set(path, node);
    return;
  }
  if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k, out);
}

const flat = (locale: "pl" | "en" | "it") => {
  const out = new Map<string, string>();
  for (const [area, dict] of Object.entries(dicts)) walk(dict[locale], area, out);
  return out;
};

/** Every text of the public site with its built-in wording in the three languages. */
export function defaultTexts(): TextEntry[] {
  const en = flat("en");
  const it = flat("it");
  return [...flat("pl")].filter(([, pl]) => pl.trim()).map(([key, pl]) => ({ key, pl, en: en.get(key) ?? pl, it: it.get(key) ?? pl }));
}

/** "{time}" · "{count}" … — the pieces the site fills in; a new wording must keep them. */
export const placeholders = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
