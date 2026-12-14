import { allowed, bearer, isDev } from "@/lib/bot/guard";
import { sendDueFollowups } from "@/lib/followup";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Sends the "Czy smakowało?" e-mails whose moment has come (lib/followup.ts). The clock
 * (/api/cron/tick) already does this every 10 minutes; this endpoint is for a scheduler that should
 * do only this. Guarded by CRON_SECRET as `Authorization: Bearer …` (or `?key=…`); open in
 * development when the secret is not set. Safe to call as often as you like: one mail per order.
 *
 * Development only: `?now=2026-01-10T20:50:00Z` pretends it is another moment.
 */
async function run(req: Request) {
  const url = new URL(req.url);
  if (!allowed(process.env.CRON_SECRET, bearer(req), url.searchParams.get("key"))) return Response.json({ ok: false, error: "forbidden" }, { status: 401 });
  const given = isDev() ? url.searchParams.get("now") : null;
  const now = given && Number.isFinite(Date.parse(given)) ? new Date(given) : new Date();
  try {
    return Response.json({ ok: true, at: now.toISOString(), ...(await sendDueFollowups(now)) });
  } catch (e) {
    console.error("[followups]", e);
    return Response.json({ ok: false, error: "failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
