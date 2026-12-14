import { after } from "next/server";
import { afterView } from "@/lib/after";
import { db } from "@/lib/db";
import { followupsSoon } from "@/lib/followup";
import { confirmOnlinePayment, trackView } from "@/lib/orders";

// an unpaid Stripe order is re-checked while its tracking page is open, at most every 15 s
const checked = new Map<string, number>();

/**
 * What the guest's tracking page polls: only this order, only what the guest may see; once it has
 * arrived also `after` (the tip and the rating of the card that rises then).
 */
export async function GET(_: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  let order = await db.find("orders", (o) => o.token === token);
  if (!order) return Response.json({ error: "not found" }, { status: 404 });
  if (order.payment.method === "online" && order.payment.status === "unpaid" && order.payment.provider === "stripe" && order.status === "new" && Date.now() - (checked.get(order.id) ?? 0) > 15_000) {
    if (checked.size > 2000) checked.clear();
    checked.set(order.id, Date.now());
    order = await confirmOnlinePayment(order);
  }
  // this poll runs every few seconds somewhere: it also wakes the "Czy smakowało?" e-mails (≤ once per 5 min)
  after(followupsSoon);
  const [view, afterwards] = await Promise.all([trackView(order), afterView(order)]);
  return Response.json({ ...view, ...(afterwards ? { after: afterwards } : {}) }, { headers: { "Cache-Control": "no-store" } });
}
