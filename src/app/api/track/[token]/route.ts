import { db } from "@/lib/db";
import { confirmOnlinePayment, trackView } from "@/lib/orders";

// an unpaid Stripe order is re-checked while its tracking page is open, at most every 15 s
const checked = new Map<string, number>();

/** What the guest's tracking page polls: only this order, only what the guest may see. */
export async function GET(_: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  let order = await db.find("orders", (o) => o.token === token);
  if (!order) return Response.json({ error: "not found" }, { status: 404 });
  if (order.payment.method === "online" && order.payment.status === "unpaid" && order.payment.provider === "stripe" && order.status === "new" && Date.now() - (checked.get(order.id) ?? 0) > 15_000) {
    if (checked.size > 2000) checked.clear();
    checked.set(order.id, Date.now());
    order = await confirmOnlinePayment(order);
  }
  return Response.json(await trackView(order), { headers: { "Cache-Control": "no-store" } });
}
