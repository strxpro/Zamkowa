import { z } from "zod";
import { cartView } from "@/components/order/cart-view";
import { computeQuote, orderSettings } from "@/components/order/pricing";
import { db } from "@/lib/db";
import { locales } from "@/lib/i18n";

/**
 * The basket of every public page, priced: the browser sends ids and quantities only, the answer
 * carries today's names, prices and pictures, the lines that are gone, the sums and the
 * suggestions. Anything else in the body (a price, a name) is dropped by the schema; a quantity is
 * brought into 1–30 the way the basket itself does it. Nothing is saved.
 */
const schema = z.object({
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1).max(80),
        variantId: z.string().max(40).nullish(),
        /** a half-and-half pizza: the other pizza */
        halfId: z.string().max(80).nullish(),
        /** what was picked on it: a choice, toppings ("itemId:choiceId") */
        choice: z.string().max(60).nullish(),
        extras: z.array(z.string().min(1).max(140)).max(12).nullish(),
        qty: z.number().finite(),
      }),
    )
    .max(40),
  locale: z.enum(locales).catch("pl"),
});

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_input" }, { status: 400 });
  const { locale } = parsed.data;
  const lines = parsed.data.lines.filter((l) => l.qty >= 1).map((l) => ({ itemId: l.itemId, variantId: l.variantId || undefined, halfId: l.halfId || undefined, choice: l.choice || undefined, extras: l.extras ?? undefined, qty: l.qty }));

  const [settings, categories, items] = await Promise.all([db.settings(), db.list("categories"), db.list("items")]);
  // the same function that prices an order (lib/orders.ts → quoteOrder): one price list, one rule for what is gone
  const quote = computeQuote({ type: "pickup", lines }, orderSettings(settings), items);
  // suggestions come from what the ordering page lists: dishes of the visible categories
  const hidden = new Set(categories.filter((c) => c.hidden).map((c) => c.id));
  const view = cartView(quote, items, locale, items.filter((i) => !hidden.has(i.categoryId)));

  return Response.json({ ...view, total: view.subtotal + view.packagingFee }, { headers: { "Cache-Control": "no-store" } });
}
