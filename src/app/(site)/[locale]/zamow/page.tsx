import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { MenuGroup } from "@/components/order/menu-list";
import { OrderPage } from "@/components/order/order-page";
import { orderSettings } from "@/components/order/pricing";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { isLocale, t } from "@/lib/i18n";
import { byOrder } from "@/lib/menu";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const d = getDict(locale, (await db.settings()).texts);
  return { title: d.order.meta.title, description: d.order.meta.description, alternates: { canonical: `/${locale}/zamow`, languages: { pl: "/pl/zamow", en: "/en/zamow", it: "/it/zamow" } } };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [settings, categories, items] = await Promise.all([db.settings(), db.list("categories"), db.list("items")]);

  // only what can be ordered online; a sold-out dish stays on the list, greyed out
  const groups: MenuGroup[] = categories
    .filter((c) => !c.hidden)
    .sort(byOrder)
    .map((c) => ({ id: c.id, name: t(c.name, locale), items: items.filter((i) => i.categoryId === c.id && i.orderable).sort(byOrder) }))
    .filter((g) => g.items.length > 0);

  // the client gets the ordering slice of the settings only — never the keys kept next to it
  return <OrderPage settings={orderSettings(settings)} groups={groups} online={process.env.STRIPE_SECRET_KEY ? "stripe" : "demo"} now={Date.now()} />;
}
