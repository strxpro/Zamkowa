import { cookies } from "next/headers";
import { cardByCode, countScan } from "@/lib/tips";

/**
 * Counts one scan of a tip card. Called once by the tip page after it has opened; a short-lived
 * cookie per card keeps refreshes and the way back from the payment page from counting again.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
  const card = typeof body?.code === "string" ? await cardByCode(body.code.slice(0, 40)) : undefined;
  if (!card || !card.active) return Response.json({ ok: false }, { status: 404 });
  const jar = await cookies();
  const name = `zk_tip_${card.id.replace(/[^A-Za-z0-9_-]/g, "")}`;
  if (!jar.get(name)) {
    await countScan(card.id);
    jar.set(name, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/tips/scan", maxAge: 60 * 60 * 6 });
  }
  return Response.json({ ok: true });
}
