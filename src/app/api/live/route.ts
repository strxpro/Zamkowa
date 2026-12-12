import { contentStamp } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Polled by open pages: when the stamp moves, the page refreshes its data (components/site/live.tsx). */
export async function GET() {
  return Response.json({ stamp: await contentStamp() }, { headers: { "Cache-Control": "no-store" } });
}
