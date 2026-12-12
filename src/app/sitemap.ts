import type { MetadataRoute } from "next";
import { locales } from "@/lib/i18n";
import { abs } from "@/lib/site";

const pages = ["", "/menu", "/zamow", "/rezerwacja", "/opinie", "/regulamin", "/prywatnosc"];

export default function sitemap(): MetadataRoute.Sitemap {
  return pages.flatMap((path) =>
    locales.map((locale) => ({
      url: abs(`/${locale}${path}`),
      changeFrequency: path === "" || path === "/menu" ? ("daily" as const) : ("monthly" as const),
      priority: path === "" ? 1 : path === "/menu" || path === "/zamow" || path === "/rezerwacja" ? 0.8 : 0.4,
      alternates: { languages: Object.fromEntries(locales.map((l) => [l, abs(`/${l}${path}`)])) },
    })),
  );
}
