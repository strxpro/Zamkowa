/**
 * POST /api/track-view — anonymous page-view counter (sent by components/site/analytics-beacon.tsx).
 *
 * Privacy by construction: no cookies, the IP address is never stored. A visitor is a hash of
 * IP + browser + day + a random salt that is replaced every day, so the same person cannot be
 * followed from one day to the next and yesterday's hashes cannot be recomputed.
 * Bots, the panel and the staff / driver pages are ignored; secret tokens in app links
 * (/track/<token>, /r/<token>, /t/<code>) never reach the store.
 */
import { createHash, randomBytes } from "node:crypto";
import { analytics, kv } from "@/lib/db";
import { isLocale } from "@/lib/i18n";
import { local } from "@/lib/util";

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|whatsapp|telegram|skype|discord|curl|wget|python|java\/|node|axios|go-http|okhttp|libwww|httpclient|monitor|uptime|pingdom|scrap|phantom|selenium|playwright|puppeteer/i;
/** pages that are not the public site, or whose address is itself a secret */
const IGNORED = /^\/(admin|api|_next|driver|screen|uploads|media)(\/|$)/;
const WITH_TOKEN = /^\/(track|r|t)\/.+/;

function deviceOf(ua: string, mobileHint: string | null): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet|playbook|silk|kindle|android(?!.*mobi)/i.test(ua)) return "tablet";
  if (mobileHint === "?1" || /mobi|iphone|ipod|android|windows phone|blackberry|opera mini/i.test(ua)) return "mobile";
  return "desktop";
}

/** Salt of the day: kept in the key/value store so every server instance hashes the same way. */
let saltOfDay: { day: string; salt: string } | null = null;
async function dailySalt(day: string): Promise<string> {
  if (saltOfDay?.day === day) return saltOfDay.salt;
  const key = "cfg:views-salt";
  let stored = await kv.get<{ day: string; salt: string }>(key).catch(() => null);
  if (stored?.day !== day) {
    await kv.set(key, { day, salt: randomBytes(24).toString("hex") }).catch(() => {});
    // read back: when two instances roll over at the same moment both end up with the stored one
    stored = (await kv.get<{ day: string; salt: string }>(key).catch(() => null)) ?? stored;
  }
  saltOfDay = stored?.day === day ? stored : { day, salt: randomBytes(24).toString("hex") };
  return saltOfDay.salt;
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase().slice(0, 80) || undefined;
  } catch {
    return undefined;
  }
}

export async function POST(request: Request) {
  try {
    const h = request.headers;
    const ua = h.get("user-agent") ?? "";
    if (!ua || ua.length > 600 || BOT.test(ua)) return done();
    // only our own pages report views
    const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").toLowerCase();
    const origin = h.get("origin");
    if (h.get("sec-fetch-site") === "cross-site" || (origin && new URL(origin).host.toLowerCase() !== host)) return done();

    const raw = await request.text();
    if (!raw || raw.length > 2000) return done();
    const body = JSON.parse(raw) as { path?: unknown; locale?: unknown; referrer?: unknown };

    let path = typeof body.path === "string" ? body.path.split(/[?#]/)[0] : "";
    if (!/^\/[\w\-./~%]*$/.test(path) || path.length > 200 || IGNORED.test(path)) return done();
    if (WITH_TOKEN.test(path)) path = `/${path.split("/")[1]}`;
    if (path.length > 1) path = path.replace(/\/+$/, "") || "/";

    const first = path.split("/")[1];
    const locale = isLocale(first) ? first : typeof body.locale === "string" && isLocale(body.locale) ? body.locale : "pl";

    const country = (h.get("x-vercel-ip-country") ?? h.get("cf-ipcountry") ?? "").toUpperCase();
    const from = typeof body.referrer === "string" && body.referrer ? hostOf(body.referrer) : undefined;
    const own = host.replace(/^www\./, "").split(":")[0];

    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "";
    const day = local().date;
    const visitor = createHash("sha256").update(`${ip}|${ua}|${day}|${await dailySalt(day)}`).digest("hex").slice(0, 16);

    await analytics.track({
      at: new Date().toISOString(),
      path,
      locale,
      ...(/^[A-Z]{2}$/.test(country) && country !== "XX" ? { country } : {}),
      device: deviceOf(ua, h.get("sec-ch-ua-mobile")),
      ...(from && from !== own ? { referrer: from } : {}),
      visitor,
    });
  } catch {
    // a broken ping must never show up as an error on the guest's side
  }
  return done();
}
