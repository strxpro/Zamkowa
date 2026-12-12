import { db } from "@/lib/db";
import { aiKeyed } from "../translate";
import { MenuManager } from "./manager";

export const metadata = { title: "Menu" };

/** /admin/menu — dishes and categories: availability, prices, order, photos, translations. */
export default async function MenuPage() {
  const [categories, items] = await Promise.all([db.list("categories"), db.list("items")]);
  return <MenuManager categories={categories} items={items} aiKeyed={aiKeyed()} />;
}
