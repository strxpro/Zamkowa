import { orderFail, quoteOrder, quoteSchema, stripeEnabled } from "@/lib/orders";

/** The same computation as placing an order, with nothing saved: the page shows these totals. */
export async function POST(req: Request) {
  const parsed = quoteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json(orderFail("bad_input"), { status: 400 });
  const { quote, settings } = await quoteOrder(parsed.data);
  // the live switches too, so a page opened before "pause" still tells the truth
  return Response.json({ quote, delivery: settings.delivery, pickup: settings.pickup, online: stripeEnabled() ? "stripe" : "demo" });
}
