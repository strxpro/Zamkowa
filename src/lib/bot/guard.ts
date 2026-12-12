import "server-only";
import crypto from "node:crypto";

/** Shared-secret checks for the machine endpoints (Telegram webhook, clock, inbound mail). */
const hash = (s: string) => crypto.createHash("sha256").update(s).digest();

/** Constant-time comparison of a presented secret with the expected one. */
export const sameSecret = (given: string | null | undefined, expected: string) => Boolean(given) && crypto.timingSafeEqual(hash(given!), hash(expected));

/** "Authorization: Bearer <token>" → token */
export const bearer = (req: Request) => req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();

export const isDev = () => process.env.NODE_ENV !== "production";

/**
 * May this request pass? With the secret set, one of `given` must match it. Without it the endpoint
 * is open in development only — a published site without the secret refuses.
 */
export function allowed(expected: string | undefined, ...given: (string | null | undefined)[]): boolean {
  if (!expected) return isDev();
  return given.some((g) => sameSecret(g, expected));
}

/**
 * The secret Telegram must present with every update. TELEGRAM_WEBHOOK_SECRET when set; otherwise one
 * derived from the bot token, so a published bot is never left open (scripts/bot-webhook.mjs and the
 * "Zarejestruj webhook" button register the same value).
 */
export function webhookSecret(): string | undefined {
  const own = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (own) return own;
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  return token ? crypto.createHash("sha256").update(`zamkowa-webhook:${token}`).digest("hex").slice(0, 48) : undefined;
}
