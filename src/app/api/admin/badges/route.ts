import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

/** Counts shown as red badges in the panel's navigation. */
export async function GET() {
  if (!(await isAdmin())) return Response.json({ error: "unauthorized" }, { status: 401 });
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const [orders, reservations, reviews, mails] = await Promise.all([db.list("orders", { since }), db.list("reservations"), db.list("reviews"), db.list("mails", { since: new Date(Date.now() - 14 * 86400000).toISOString() })]);
  return Response.json({
    // an online order that is not paid yet is not the kitchen's business
    orders: orders.filter((o) => o.status === "new" && !(o.payment.method === "online" && o.payment.status === "unpaid")).length,
    reservations: reservations.filter((r) => r.status === "pending").length,
    reviews: reviews.filter((r) => r.status === "pending").length,
    mails: mails.filter((m) => m.direction === "in" && (m.status === "new" || m.status === "summarised")).length,
  });
}
