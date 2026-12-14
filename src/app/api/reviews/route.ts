import { z } from "zod";
import { db } from "@/lib/db";
import { isLocale } from "@/lib/i18n";
import { publishedReviews, reviewStats, submitReview, toPublic, visitorKey } from "@/lib/reviews";

const Body = z.object({
  rating: z.number(),
  name: z.string().max(200).optional(),
  text: z.string().max(5000).optional(),
  contact: z.string().max(300).optional(),
  /** address answered by POST /api/reviews/photo; anything else (also a non-string) is dropped by submitReview */
  photo: z.unknown().optional(),
  locale: z.string().optional(),
  source: z.string().optional(),
  /** the tracking token of the order this review is about (the card on the tracking page) */
  order: z.string().min(12).max(80).optional(),
  /** honeypot: a field no person can see */
  website: z.string().optional(),
  /** milliseconds the form was open in the browser */
  elapsed: z.number().optional(),
});

/** Published reviews with the public fields only (no contact, no source) + the site's own average. */
export async function GET() {
  const list = await publishedReviews();
  return Response.json({ reviews: list.map(toPublic), ...reviewStats(list) });
}

/**
 * A guest sends a review. Answers { id, token, status, google }:
 *   status "pending"   → it waits for the owner (the page says "it went straight to the owner")
 *   status "published" → it is on the site
 *   google true        → show the "also post it on Google" step
 *   held true          → a good review with a photo: it shows up once the owner has seen the picture
 * Errors: 400 { error: "rating" | "text" }, 429 { error: "limit" }.
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "rating" }, { status: 400 });
  const b = parsed.data;

  // scripts: they fill the hidden field or answer faster than anyone can tap five stars.
  // They get a friendly "ok" and nothing is stored — no hint about what gave them away.
  if (b.website?.trim() || !(typeof b.elapsed === "number" && b.elapsed >= 3000)) {
    return Response.json({ id: "", token: "", status: "pending", google: false });
  }

  // the token proves the order; only one that has reached the guest can be rated
  const order = b.order ? await db.find("orders", (o) => o.token === b.order && (o.status === "delivered" || o.status === "picked_up")) : undefined;
  if (b.order && !order) return Response.json({ error: "rating" }, { status: 400 });
  const out = await submitReview({ rating: b.rating, name: b.name, text: b.text, contact: b.contact, photo: b.photo, locale: isLocale(b.locale) ? b.locale : "pl", source: b.source, order: order ? { id: order.id, code: order.code, demo: order.demo } : undefined }, visitorKey(req.headers));
  if ("error" in out) return Response.json({ error: out.error }, { status: out.error === "limit" ? 429 : 400 });
  return Response.json({ id: out.review.id, token: out.token, status: out.review.status, google: out.google, held: out.held });
}
