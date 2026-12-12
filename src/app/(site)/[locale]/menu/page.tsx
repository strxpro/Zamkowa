import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MenuView, type MenuGroup } from "@/components/menu/view";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { isLocale, t } from "@/lib/i18n";
import { byOrder, dailyPick } from "@/lib/menu";
import { categoryPhoto } from "@/lib/photos";
import { local } from "@/lib/util";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const d = getDict(locale, (await db.settings()).texts);
  return { title: d.menu.meta.title, description: d.menu.meta.description, alternates: { canonical: `/${locale}/menu`, languages: { pl: "/pl/menu", en: "/en/menu", it: "/it/menu" } } };
}

export default async function MenuPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [settings, categories, items] = await Promise.all([db.settings(), db.list("categories"), db.list("items")]);

  const dayNo = Math.floor(Date.parse(`${local().date}T00:00:00Z`) / 86_400_000);
  const groups: MenuGroup[] = categories
    .filter((c) => !c.hidden)
    .sort(byOrder)
    .map((c) => {
      const list = items.filter((i) => i.categoryId === c.id).sort(byOrder);
      // the picture of a category: its stock cut-out, else the picture of one of its dishes
      const src = categoryPhoto(c.id, dayNo)?.cut ?? (list.find((i) => i.featured && (i.photo || i.image)) ?? list.find((i) => i.photo || i.image))?.photo ?? list.find((i) => i.image)?.image;
      return { id: c.id, name: t(c.name, locale), note: t(c.note, locale) || undefined, src, items: list };
    })
    .filter((g) => g.items.length > 0);

  return <MenuView groups={groups} pickId={dailyPick(items, settings)?.id} />;
}
