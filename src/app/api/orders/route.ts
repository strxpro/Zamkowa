import { callerIp } from "@/lib/geo";
import { createOrder, orderFail, orderSchema, rateHit, rateOk } from "@/lib/orders";

const WINDOW = 10 * 60_000;
const LIMIT = 6;

/**
 * Place an order. The body only says WHAT the guest wants; every price, fee and rule is recomputed
 * from the database in createOrder(). Errors come back as { error, code } — the page translates `code`.
 */
export async function POST(req: Request) {
  const parsed = orderSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ...orderFail("bad_input"), fields: parsed.error.issues.map((i) => i.path.join(".")) }, { status: 400 });
  const key = `order:${callerIp(req)}`;
  if (!(await rateOk(key, LIMIT, WINDOW))) return Response.json(orderFail("rate_limited"), { status: 429 });
  try {
    const result = await createOrder(parsed.data);
    if ("error" in result) return Response.json(result, { status: result.code === "payment_failed" ? 502 : 409 });
    await rateHit(key, WINDOW);
    return Response.json({ token: result.order.token, code: result.order.code, payUrl: result.payUrl });
  } catch (e) {
    console.error("[orders] create", e);
    return Response.json(orderFail("server"), { status: 500 });
  }
}
