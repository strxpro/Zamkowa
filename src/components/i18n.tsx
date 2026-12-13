"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Dict } from "@/lib/dict";
import { t as pick, type L10n, type Locale } from "@/lib/i18n";
import { tie } from "@/lib/fill";
import { money as fmt } from "@/lib/util";

type Value = { locale: Locale; d: Dict; t: (v: L10n | string | undefined | null) => string; money: (grosze: number) => string; href: (path: string) => string };
const Ctx = createContext<Value | null>(null);

/** Wrap a page once (the site layout does it); every client component below reads texts with useI18n(). */
export function I18nProvider({ locale, d, children }: { locale: Locale; d: Dict; children: ReactNode }) {
  const value = useMemo<Value>(
    () => ({
      locale,
      d,
      t: (v) => tie(pick(v, locale)),
      money: (g) => fmt(g, locale),
      // localized internal link: href("/menu") → "/pl/menu"
      href: (path) => `/${locale}${path === "/" ? "" : path}`,
    }),
    [locale, d],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): Value {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n needs <I18nProvider> above it");
  return v;
}
