import { confirmCheckout, failTip, stripeEnabled, stripeSignatureOk } from "@/lib/tips";

type StripeEvent = { type?: string; data?: { object?: { id?: string; client_reference_id?: string | null } } };

/**
 * Optional Stripe webhook (Dashboard → Developers → Webhooks → https://…/api/tips/webhook, events
 * checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired).
 * It settles a tip even when the guest closes the tab before coming back to the thank-you page.
 * Nothing in the event is trusted: the session is read again from Stripe before a tip is marked paid.
 */
export async function POST(req: Request) {
  if (!stripeEnabled()) return Response.json({ error: "payments are not configured" }, { status: 404 });
  const raw = await req.text();
  if (!stripeSignatureOk(raw, req.headers.get("stripe-signature"))) return Response.json({ error: "bad signature" }, { status: 400 });
  let event: StripeEvent;
  try {
    event = JSON.parse(raw) as StripeEvent;
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  const session = event.data?.object;
  const tipId = session?.client_reference_id;
  if (session?.id && tipId) {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") await confirmCheckout(tipId, session.id);
    else if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
      // only when Stripe agrees that nothing was paid
      if ((await confirmCheckout(tipId, session.id)) === "pending") await failTip(tipId);
    }
  }
  return Response.json({ received: true });
}
