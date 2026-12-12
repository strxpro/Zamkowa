import { driverDeliver, driverView } from "@/lib/orders";
import { bad, driverByToken, notFound, orderIdOf, type Ctx } from "../../driver";

/** "Dostarczone" (+ whether the cash was taken at the door). */
export async function POST(req: Request, ctx: Ctx) {
  const driver = await driverByToken((await ctx.params).token);
  if (!driver) return notFound();
  const input = await orderIdOf(req);
  if (!input) return bad("Brak numeru zamówienia.", 400);
  const result = await driverDeliver(driver, input.orderId, input.body.cashCollected === true);
  if ("error" in result) return bad(result.error);
  return Response.json(await driverView(driver));
}
