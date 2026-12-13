import { halfMenu } from "@/components/order/half-menu";
import { db } from "@/lib/db";
import { isLocale } from "@/lib/i18n";

/**
 * What the half-and-half builder chooses from: the sizes and the pizzas that can be a half, with
 * names in the guest's language, pictures and today's prices. Read-only; the price of what is
 * built is set again by computeQuote() when it lands in the basket.
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("locale") ?? "";
  const locale = isLocale(raw) ? raw : "pl";
  const [settings, categories, items] = await Promise.all([db.settings(), db.list("categories"), db.list("items")]);
  const hidden = new Set(categories.filter((c) => c.hidden).map((c) => c.id));
  return Response.json(
    halfMenu(
      items.filter((i) => !hidden.has(i.categoryId)),
      settings,
      locale,
    ),
    { headers: { "Cache-Control": "no-store" } },
  );
}
