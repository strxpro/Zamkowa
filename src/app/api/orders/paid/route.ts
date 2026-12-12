import { confirmStripeSession } from "@/lib/orders";
import { abs } from "@/lib/site";

/**
 * Webhook-free payment confirmation: Stripe can return the guest here with ?session_id=…; the
 * session is verified with Stripe's API, the order is marked paid, and the guest lands on tracking.
 */
export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("session_id") ?? "";
  const order = await confirmStripeSession(sessionId);
  if (!order) return Response.json({ error: "Nie znaleziono płatności." }, { status: 404 });
  return Response.redirect(abs(`/track/${order.token}?paid=${order.payment.status === "paid" ? 1 : 0}`), 303);
}
