import { driverStart, driverView } from "@/lib/orders";
import { bad, driverByToken, notFound, orderIdOf, type Ctx } from "../../driver";

/** START: the order is on the way, the guest sees the live map from this moment. */
export async function POST(req: Request, ctx: Ctx) {
  const driver = await driverByToken((await ctx.params).token);
  if (!driver) return notFound();
  const input = await orderIdOf(req);
  if (!input) return bad("Brak numeru zamówienia.", 400);
  const { lat, lng } = input.body;
  const pos = typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : undefined;
  const result = await driverStart(driver, input.orderId, pos);
  if ("error" in result) return bad(result.error);
  return Response.json(await driverView(driver));
}
