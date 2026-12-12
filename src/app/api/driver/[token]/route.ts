import { driverView } from "@/lib/orders";
import { driverByToken, notFound, type Ctx } from "../driver";

/** Everything the driver's phone shows: own courses, courses to take, today's numbers. */
export async function GET(_: Request, ctx: Ctx) {
  const driver = await driverByToken((await ctx.params).token);
  if (!driver) return notFound();
  return Response.json(await driverView(driver), { headers: { "Cache-Control": "no-store" } });
}
