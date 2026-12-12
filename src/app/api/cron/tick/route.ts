import { tick } from "@/lib/bot/clock";
import { allowed, bearer, isDev } from "@/lib/bot/guard";
import { books, eveningReport, morningBrief } from "@/lib/bot/report";
import { local } from "@/lib/util";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * The clock: call it every ~10 minutes (GitHub Actions `.github/workflows/clock.yml`, Vercel Cron,
 * cron-job.org…). Guarded by CRON_SECRET as `Authorization: Bearer …` or `?key=…`; open in
 * development when the secret is not set. Safe to call as often as you like.
 *
 * Development only: `?now=2026-01-10T20:50:00Z` pretends it is another moment,
 * `?preview=report|morning` returns the text of a daily message without sending anything.
 */
async function run(req: Request) {
  const url = new URL(req.url);
  if (!allowed(process.env.CRON_SECRET, bearer(req), url.searchParams.get("key"))) return Response.json({ ok: false, error: "forbidden" }, { status: 401 });

  let now: Date | undefined;
  if (isDev()) {
    const given = url.searchParams.get("now");
    if (given && Number.isFinite(Date.parse(given))) now = new Date(given);
    const preview = url.searchParams.get("preview");
    if (preview === "report" || preview === "morning") {
      const date = local(now ?? new Date()).date;
      const b = await books();
      return Response.json({ ok: true, preview, date, text: preview === "report" ? eveningReport(b, date) : morningBrief(b, date) });
    }
  }
  try {
    return Response.json({ ok: true, ...(await tick(url.searchParams.get("by")?.slice(0, 24) || req.headers.get("user-agent")?.split("/")[0]?.slice(0, 24) || "cron", { now })) });
  } catch (e) {
    console.error("[clock]", e);
    return Response.json({ ok: false, error: "tick failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
