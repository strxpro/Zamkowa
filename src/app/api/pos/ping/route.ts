import { posGuard, posJson, posRead } from "@/lib/pos";

export const dynamic = "force-dynamic";

/** GET /api/pos/ping — "is the key right?" Works before the integration is switched on. */
export async function GET(request: Request) {
  const g = await posGuard(request, { allowDisabled: true });
  if (g instanceof Response) return g;
  await posRead("ping");
  return posJson({ ok: true, name: g.settings.name, time: new Date().toISOString(), enabled: g.settings.integrations.pos.enabled });
}
