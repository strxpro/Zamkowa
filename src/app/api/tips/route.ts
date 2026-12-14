import { z } from "zod";
import { isLocale } from "@/lib/i18n";
import { visitorKey } from "@/lib/reviews";
import { startOrderTip, startTip, type TipError } from "@/lib/tips";

const Body = z.object({
  code: z.string().min(1).max(40).optional(),
  /** the tracking token of a delivered order: a tip for its driver (lib/tips.ts startOrderTip) */
  order: z.string().min(12).max(80).optional(),
  /** grosze */
  amount: z.number(),
  rating: z.number().optional(),
  message: z.string().max(2000).optional(),
  locale: z.string().optional(),
  /** demo mode: the fake method picked in the simulated payment sheet */
  simulate: z.enum(["blik", "card"]).optional(),
});

const status: Record<TipError, number> = { card: 404, amount: 400, demo: 400, limit: 429, provider: 502 };

/**
 * A guest leaves a tip on /t/<code> — or, with `order` instead of `code`, for the driver on the
 * tracking page of an order that has arrived.
 *   Stripe configured → { tipId, url }: send the browser to `url` (Stripe Checkout: card + BLIK)
 *   demo mode         → { tipId, paid: true }: the simulated payment is recorded as a sample tip
 * The amount and who it is for are checked again here; shares are computed on the server when paid.
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "amount" }, { status: 400 });
  const b = parsed.data;
  const locale = isLocale(b.locale) ? b.locale : "pl";
  if (!b.order && !b.code) return Response.json({ error: "card" }, { status: 404 });
  const out = b.order
    ? await startOrderTip({ token: b.order, amount: b.amount, locale, simulate: b.simulate }, visitorKey(req.headers))
    : await startTip({ code: b.code, amount: b.amount, rating: b.rating, message: b.message, locale, simulate: b.simulate }, visitorKey(req.headers));
  if ("error" in out) return Response.json({ error: out.error }, { status: status[out.error] });
  return Response.json(out);
}
