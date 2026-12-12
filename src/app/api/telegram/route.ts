import { after } from "next/server";
import { lastTick, tick } from "@/lib/bot/clock";
import { allowed, isDev, webhookSecret } from "@/lib/bot/guard";
import { handleUpdate, type Update } from "@/lib/bot/handle";
import { admins, botEnabled } from "@/lib/bot/telegram";
import { kv } from "@/lib/db";
import { local } from "@/lib/util";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** update ids handled by this process (Telegram repeats an update until it gets a 200) */
const seen = new Set<number>();

/** Health check: scripts/dev-all.mjs waits for it, the panel's connection page links to it. */
export function GET() {
  return Response.json({ ok: true, bot: botEnabled() });
}

/**
 * Telegram webhook. Always answers 200 at once (the work runs after the response), so Telegram never
 * retries a slow AI call. In development `?wait=1` runs the update first and returns what the bot
 * said — that is how the bot is tested without a Telegram connection (`&trust=1` lets the test act
 * as the owner while no bot and no admin id is configured).
 */
export async function POST(req: Request) {
  if (!allowed(webhookSecret(), req.headers.get("x-telegram-bot-api-secret-token"))) return Response.json({ ok: false, error: "forbidden" }, { status: 401 });

  let update: Update;
  try {
    update = (await req.json()) as Update;
  } catch {
    return Response.json({ ok: true, skipped: "not json" });
  }
  if (!update || typeof update.update_id !== "number") return Response.json({ ok: true, skipped: "no update_id" });

  const fresh = !seen.has(update.update_id) && (await kv.once(`tgu:${local().date}:${update.update_id}`).catch(() => true));
  if (!fresh) return Response.json({ ok: true, duplicate: true });
  seen.add(update.update_id);
  if (seen.size > 2000) for (const id of [...seen].slice(0, 1000)) seen.delete(id);

  const query = new URL(req.url).searchParams;
  if (isDev() && query.get("wait") === "1") {
    // `&trust=1`: treat the sender as the owner — only on a machine where no bot and no admin is set up
    const trusted = query.get("trust") === "1" && !botEnabled() && admins().length === 0;
    return Response.json({ ok: true, out: await handleUpdate(update, { trusted }) });
  }

  after(async () => {
    await handleUpdate(update);
    // every message also knocks on the clock, in case no external pinger is set up
    const last = await lastTick();
    if (!last || Date.now() - Date.parse(last.at) > 15 * 60_000) await tick("telegram").catch(() => {});
  });
  return Response.json({ ok: true });
}
