/** "do {time}" + { time: "22:00" } → "do 22:00". Lives apart from lib/dict so client components can use it without bundling the dictionaries. */
export const fill = (template: string, vars: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
