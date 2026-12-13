/** "do {time}" + { time: "22:00" } → "do 22:00". Lives apart from lib/dict so client components can use it without bundling the dictionaries. */
export const fill = (template: string, vars: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));

/**
 * A one-letter word never ends a line ("w", "z", "i", "a", "o", "u"; "e", "a" in Italian): it is tied
 * to the word after it with a no-break space. `getDict` does it for the dictionary, `useI18n().t` for
 * names and descriptions that come from the database.
 */
export const tie = (text: string) => text.replace(/(?<=^|[\s(„“"«])(\p{L})[ \t]+(?=\S)/gu, "$1\u00a0");
