import { z } from "zod";
import { driverPosition } from "@/lib/orders";
import { bad, driverByToken, notFound, type Ctx } from "../../driver";

const schema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  heading: z.number().min(0).max(360).nullish(),
  speed: z.number().min(0).max(80).nullish(),
});

/** A GPS fix (real or simulated) from the driver's phone, at most every 4 s. */
export async function POST(req: Request, ctx: Ctx) {
  const driver = await driverByToken((await ctx.params).token);
  if (!driver) return notFound();
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Nieprawidłowa pozycja.", 400);
  const { lat, lng, heading, speed } = parsed.data;
  return Response.json(await driverPosition(driver, { lat, lng, heading: heading ?? undefined, speed: speed ?? undefined }));
}
