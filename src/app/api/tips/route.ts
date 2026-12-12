import { z } from "zod";
import { isLocale } from "@/lib/i18n";
import { visitorKey } from "@/lib/reviews";
import { startTip, type TipError } from "@/lib/tips";

const Body = z.object({
  code: z.string().min(1).max(40),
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
 * A guest leaves a tip on /t/<code>.
 *   Stripe configured → { tipId, url }: send the browser to `url` (Stripe Checkout: card + BLIK)
 *   demo mode         → { tipId, paid: true }: the simulated payment is recorded as a sample tip
 * The amount and who it is for are checked again here; shares are computed on the server when paid.
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "amount" }, { status: 400 });
  const b = parsed.data;
  const out = await startTip({ code: b.code, amount: b.amount, rating: b.rating, message: b.message, locale: isLocale(b.locale) ? b.locale : "pl", simulate: b.simulate }, visitorKey(req.headers));
  if ("error" in out) return Response.json({ error: out.error }, { status: status[out.error] });
  return Response.json(out);
}
