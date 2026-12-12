import { liveFloor, sweepLive } from "@/lib/availability";

export const dynamic = "force-dynamic";

/**
 * GET /api/floor/live — the room right now for anyone: tables, their state (free / soon / taken /
 * blocked) and the plan. No guest names. The booking page and the home page poll it.
 */
export async function GET() {
  await sweepLive().catch((e) => console.error("[floor] sweep", e));
  return Response.json(await liveFloor(), { headers: { "Cache-Control": "no-store" } });
}
