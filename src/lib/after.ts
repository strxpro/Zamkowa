import "server-only";
/**
 * What the tracking page offers once the order has arrived: a tip for the driver (lib/tips.ts
 * startOrderTip) and a quick rating that becomes a review of this order (POST /api/reviews with the
 * tracking token). Only what the card needs, and only for an order that has arrived.
 */
import { db } from "./db";
import { stripeEnabled, TIP_MAX, TIP_MIN } from "./tips";
import type { Order } from "./types";

export type AfterView = {
  /** tip amounts to tap, grosze, smallest first (settings.tips.presets) */
  presets: number[];
  min: number;
  max: number;
  /** no payment provider: the payment is only simulated, and the card says so */
  demo: boolean;
  /** paid at the door or the bar (cash, card terminal): nothing could be added online before */
  inPerson: boolean;
  /** the tip the guest already added at checkout */
  included: number;
  /** tips left on the tracking page for this order and paid */
  tipped: number;
  /** the guest's rating of this order, when it was rated on the tracking page */
  rated: number | null;
  /** a rating below this needs a few words (settings.reviews.publishMinStars, as on the reviews page) */
  wordsBelow: number;
};

export async function afterView(order: Order): Promise<AfterView | undefined> {
  if (order.status !== "delivered" && order.status !== "picked_up") return undefined;
  const since = order.createdAt;
  const [settings, tips, reviews] = await Promise.all([db.settings(), db.list("tips", { since }), db.list("reviews", { since })]);
  const presets = [...new Set(settings.tips.presets.filter((p) => Number.isInteger(p) && p >= TIP_MIN && p <= TIP_MAX))].sort((a, b) => a - b).slice(0, 3);
  return {
    presets: presets.length ? presets : [500, 1000, 2000],
    min: TIP_MIN,
    max: TIP_MAX,
    demo: !stripeEnabled(),
    inPerson: order.payment.method !== "online",
    included: order.tip ?? 0,
    tipped: tips.filter((t) => t.orderId === order.id && t.payment.status === "paid").reduce((s, t) => s + t.amount, 0),
    rated: reviews.find((r) => r.orderId === order.id)?.rating ?? null,
    wordsBelow: settings.reviews.publishMinStars,
  };
}
