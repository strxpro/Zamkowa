import { confirmStripeSession } from "@/lib/orders";
import { abs } from "@/lib/site";

/**
 * Webhook-free payment confirmation: Stripe can return the guest here with ?session_id=…; the
 * session is verified with Stripe's API and the order is marked paid. A paid order goes straight to
 * tracking, one still waiting for its money to the payment page (which keeps checking).
 */
export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("session_id") ?? "";
  const order = await confirmStripeSession(sessionId);
  if (!order) return Response.json({ error: "Nie znaleziono płatności." }, { status: 404 });
  return Response.redirect(abs(order.payment.status === "paid" ? `/track/${order.token}?paid=1` : `/pay/${order.token}?r=ok`), 303);
}
