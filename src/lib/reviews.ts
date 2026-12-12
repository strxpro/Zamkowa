import "server-only";
/**
 * Guest reviews: taking one in from the site, moderation (panel, Telegram buttons, voice assistant)
 * and what the public pages may show.
 *
 * The rule the owner asked for, driven by settings.reviews (never hard-coded):
 *   rating <  publishMinStars → stays "pending": only the owner sees it until she decides
 *   rating >= publishMinStars → "published" at once
 *   rating >= googleMinStars  → the guest is also invited to repeat it on Google
 * The Google link itself is offered to every guest, whatever the rating (see the reviews page).
 */
import crypto from "node:crypto";
import { db, kv } from "./db";
import { reviewCreated } from "./hooks";
import type { Locale } from "./i18n";
import type { Review, ReviewStatus, Settings } from "./types";
import { local, secret, uid } from "./util";

export const REVIEW_MAX = 1000;
/** reviews one visitor (IP) may send per restaurant day */
export const REVIEWS_PER_DAY = 3;
/** name stored when the guest leaves the field empty (the public wall shows it in the reader's language) */
export const GUEST_NAME = "Gość";

const sources: Review["source"][] = ["site", "order", "tip", "qr"];

/**
 * Plain text only: HTML tags and control characters out, line breaks tamed, cut to `max`.
 * A lone "<" or ">" ("I <3 pizza") stays — the text is never rendered as HTML anywhere.
 */
export function cleanText(raw: unknown, max: number, singleLine = false): string {
  let s = String(raw ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\/?[a-zA-Z!?][^>]*>/g, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\r\n?/g, "\n");
  s = singleLine ? s.replace(/\s+/g, " ") : s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  return s.trim().slice(0, max).trim();
}

/** Anonymous key of the caller for rate limits: a hash of the IP, never the IP itself. */
export function visitorKey(headers: Headers): string {
  const ip = headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "local";
  return crypto.createHash("sha256").update(`zk:${ip}`).digest("hex").slice(0, 16);
}

/** Count one more hit under `key`; false when the limit is already used up. */
export async function underLimit(key: string, max: number): Promise<boolean> {
  const used = (await kv.get<number>(key)) ?? 0;
  if (used >= max) return false;
  await kv.set(key, used + 1);
  return true;
}

/** What happens to a rating under the current settings. */
export function reviewPolicy(rating: number, s: Settings["reviews"]) {
  return { publish: rating >= s.publishMinStars, google: rating >= s.googleMinStars };
}

export type ReviewInput = { rating: unknown; name?: unknown; text?: unknown; contact?: unknown; locale: Locale; source?: unknown };
export type ReviewError = "rating" | "text" | "limit";
export type SubmitResult = { review: Review; google: boolean; token: string } | { error: ReviewError };

/**
 * A guest's review from the site. Validates, applies the publish rule, stores it and tells the owner
 * (hooks → Telegram with moderate / reply buttons). `token` lets the same guest add a contact later.
 */
export async function submitReview(input: ReviewInput, visitor: string): Promise<SubmitResult> {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "rating" };
  const settings = await db.settings();
  const policy = reviewPolicy(rating, settings.reviews);
  const text = cleanText(input.text, REVIEW_MAX);
  // a low rating without a word tells the owner nothing she could fix
  if (!policy.publish && text.length < 3) return { error: "text" };
  if (!(await underLimit(`rl:review:${local().date}:${visitor}`, REVIEWS_PER_DAY))) return { error: "limit" };

  const now = new Date().toISOString();
  const contact = policy.publish ? "" : cleanText(input.contact, 120, true);
  const review: Review = {
    id: uid(),
    rating: rating as Review["rating"],
    name: cleanText(input.name, 40, true) || GUEST_NAME,
    text,
    locale: input.locale,
    source: sources.find((s) => s === input.source) ?? "site",
    ...(contact ? { contact } : {}),
    status: policy.publish ? "published" : "pending",
    ...(policy.google ? { googlePrompted: true } : {}),
    createdAt: now,
    ...(policy.publish ? { publishedAt: now } : {}),
  };
  await db.save("reviews", review);
  const token = secret(12);
  await kv.set(`review:edit:${review.id}`, token);
  await reviewCreated(review);
  return { review, google: policy.google, token };
}

/** The guest adds a phone / e-mail after sending a low rating (only with the token from submitReview). */
export async function addReviewContact(id: string, token: string, contact: unknown): Promise<Review | { error: string }> {
  const expected = await kv.get<string>(`review:edit:${id}`);
  if (!expected || !token || expected !== token) return { error: "forbidden" };
  const clean = cleanText(contact, 120, true);
  if (clean.length < 5) return { error: "contact" };
  const r = await db.update("reviews", id, (doc) => {
    doc.contact = clean;
  });
  if (!r) return { error: "missing" };
  await kv.del(`review:edit:${id}`);
  return r;
}

export async function setReviewStatus(id: string, status: ReviewStatus): Promise<Review | { error: string }> {
  const r = await db.update("reviews", id, (doc) => {
    doc.status = status;
    if (status === "published") doc.publishedAt = doc.publishedAt ?? new Date().toISOString();
  });
  return r ?? { error: "Nie ma takiej opinii." };
}

/** The owner's public answer shown under the review; an empty text removes it. */
export async function replyToReview(id: string, text: string): Promise<Review | { error: string }> {
  const clean = cleanText(text, 1500);
  const r = await db.update("reviews", id, (doc) => {
    if (clean) doc.reply = { text: clean, at: new Date().toISOString() };
    else delete doc.reply;
  });
  return r ?? { error: "Nie ma takiej opinii." };
}

export async function deleteReview(id: string): Promise<void> {
  await db.remove("reviews", id);
  await kv.del(`review:edit:${id}`).catch(() => {});
}

/** Reviews the site may show: published ones, newest first. */
export async function publishedReviews(): Promise<Review[]> {
  return (await db.list("reviews")).filter((r) => r.status === "published").sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt));
}

export type PublicReview = Pick<Review, "id" | "rating" | "name" | "text" | "reply" | "createdAt" | "demo">;

/** Only the fields a public page needs (no contact, no source, no locale). */
export const toPublic = (r: Review): PublicReview => ({ id: r.id, rating: r.rating, name: r.name, text: r.text, createdAt: r.createdAt, ...(r.reply ? { reply: r.reply } : {}), ...(r.demo ? { demo: true } : {}) });

/** Average and count of the site's own published reviews. Sample rows from the seed are not guests: they never count. */
export function reviewStats(list: Pick<Review, "rating" | "demo">[]): { count: number; average: number } {
  const real = list.filter((r) => !r.demo);
  return { count: real.length, average: real.length ? real.reduce((s, r) => s + r.rating, 0) / real.length : 0 };
}
