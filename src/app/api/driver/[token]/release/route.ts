import { driverRelease, driverView } from "@/lib/orders";
import { bad, driverByToken, notFound, orderIdOf, type Ctx } from "../../driver";

/** "Oddaj kurs" — back to the pool, only before START. */
export async function POST(req: Request, ctx: Ctx) {
  const driver = await driverByToken((await ctx.params).token);
  if (!driver) return notFound();
  const input = await orderIdOf(req);
  if (!input) return bad("Brak numeru zamówienia.", 400);
  const result = await driverRelease(driver, input.orderId);
  if ("error" in result) return bad(result.error);
  return Response.json(await driverView(driver));
}
