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
import { db, kv, removeUpload, storeUpload, uploadKey } from "./db";
import { reviewCreated } from "./hooks";
import type { Locale } from "./i18n";
import type { Review, ReviewStatus, Settings } from "./types";
import { local, secret, uid } from "./util";

export const REVIEW_MAX = 1000;
/** reviews one visitor (IP) may send per restaurant day */
export const REVIEWS_PER_DAY = 3;
/** name stored when the guest leaves the field empty (the public wall shows it in the reader's language) */
export const GUEST_NAME = "Gość";
/** pictures one visitor (IP) may upload per restaurant day: one per review, with room to swap it a few times */
export const PHOTOS_PER_DAY = 12;
/** the browser shrinks a picture to a few hundred kB before sending; this is the ceiling for anything else */
export const PHOTO_MAX_BYTES = 6 * 1024 * 1024;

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

/* ───────────────────────── the picture a guest may attach ───────────────────────── */

const PHOTO_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type PhotoType = keyof typeof PHOTO_EXT;

/** The real type of a picture, read from its first bytes (the file name and the declared type can lie). */
export function sniffPhoto(b: Uint8Array): PhotoType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** "reviews/<time>-<18 hex>.jpg": the only shape `storeReviewPhoto` gives a file */
const PHOTO_KEY = /^reviews\/[a-z0-9]+-[a-f0-9]{18}\.(?:jpg|png|webp)$/;
/** Storage key of `url` when it is an address our own review upload produced, else null. */
function photoKey(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 400) return null;
  const key = uploadKey(url);
  return key && PHOTO_KEY.test(key) ? key : null;
}
/** kv entry written at upload and removed once a review took the picture: a URL without it is not accepted */
const photoTicket = (key: string) => `review:photo:${key}`;

/**
 * Stores a guest's picture (bytes already checked with `sniffPhoto`) under a random name nobody can
 * guess and returns its public URL. The picture is not shown anywhere until a review carries it.
 */
export async function storeReviewPhoto(bytes: Uint8Array<ArrayBuffer>, type: PhotoType): Promise<string> {
  const name = `${crypto.randomBytes(9).toString("hex")}.${PHOTO_EXT[type]}`;
  const url = await storeUpload(new File([bytes], name, { type }), "reviews");
  const key = photoKey(url);
  if (!key) throw new Error(`Unexpected upload address: ${url}`);
  await kv.set(photoTicket(key), Date.now());
  return url;
}

/** The guest took the picture off the form before sending: delete the file. A picture a review already carries stays. */
export async function discardReviewPhoto(url: unknown): Promise<boolean> {
  const key = photoKey(url);
  if (!key || !(await kv.get(photoTicket(key)))) return false;
  await kv.del(photoTicket(key));
  return removeUpload(url as string);
}

/** The owner removes the picture from a review (the text and the rating stay). */
export async function removeReviewPhoto(id: string): Promise<Review | { error: string }> {
  const photo = (await db.get("reviews", id))?.photo;
  const r = await db.update("reviews", id, (doc) => {
    delete doc.photo;
  });
  if (!r) return { error: "Nie ma takiej opinii." };
  if (photo) await removeUpload(photo);
  return r;
}

/** What happens to a rating under the current settings. */
export function reviewPolicy(rating: number, s: Settings["reviews"]) {
  return { publish: rating >= s.publishMinStars, google: rating >= s.googleMinStars };
}

export type ReviewInput = {
  rating: unknown;
  name?: unknown;
  text?: unknown;
  contact?: unknown;
  /** URL answered by POST /api/reviews/photo */
  photo?: unknown;
  locale: Locale;
  source?: unknown;
  /** the order it is about, when the caller has proved it (its tracking token): one review per order */
  order?: { id: string; code: string; demo?: boolean };
};
export type ReviewError = "rating" | "text" | "limit";
export type SubmitResult = { review: Review; google: boolean; token: string; /** a good rating that would be public at once, held back because it carries a photo the owner has not seen */ held: boolean } | { error: ReviewError };

/**
 * A guest's review from the site. Validates, applies the publish rule, stores it and tells the owner
 * (hooks → Telegram with moderate / reply buttons). `token` lets the same guest add a contact later.
 */
export async function submitReview(input: ReviewInput, visitor: string): Promise<SubmitResult> {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "rating" };
  // an order is rated once: a second send (another tab, a double tap) answers with the first review
  const order = input.order;
  const earlier = order ? await db.find("reviews", (r) => r.orderId === order.id) : undefined;
  if (earlier) return { review: earlier, google: false, token: "", held: false };
  const settings = await db.settings();
  const policy = reviewPolicy(rating, settings.reviews);
  const text = cleanText(input.text, REVIEW_MAX);
  // a low rating without a word tells the owner nothing she could fix
  if (!policy.publish && text.length < 3) return { error: "text" };
  if (!(await underLimit(`rl:review:${local().date}:${visitor}`, REVIEWS_PER_DAY))) return { error: "limit" };

  const now = new Date().toISOString();
  const contact = policy.publish ? "" : cleanText(input.contact, 120, true);
  // only a picture our own upload stored and no other review has taken; anything else is dropped without a word
  const photoAt = photoKey(input.photo);
  const photo = photoAt && (await kv.get(photoTicket(photoAt)).catch(() => null)) ? (input.photo as string) : "";
  // a guest's picture never goes public unseen: with a photo even a five-star review waits for the owner;
  // nor does a rating of a sample order (its tracking link is public): it is kept as a sample, for the owner only
  const live = policy.publish && !photo && !order?.demo;
  const review: Review = {
    id: uid(),
    rating: rating as Review["rating"],
    name: cleanText(input.name, 40, true) || GUEST_NAME,
    text,
    locale: input.locale,
    source: order ? "order" : (sources.find((s) => s === input.source) ?? "site"),
    ...(order ? { orderId: order.id, orderCode: order.code } : {}),
    ...(order?.demo ? { demo: true } : {}),
    ...(contact ? { contact } : {}),
    ...(photo ? { photo } : {}),
    status: live ? "published" : "pending",
    ...(policy.google ? { googlePrompted: true } : {}),
    createdAt: now,
    ...(live ? { publishedAt: now } : {}),
  };
  await db.save("reviews", review);
  if (photo && photoAt) await kv.del(photoTicket(photoAt)).catch(() => {});
  const token = secret(12);
  await kv.set(`review:edit:${review.id}`, token);
  await reviewCreated(review);
  return { review, google: policy.google, token, held: policy.publish && !live };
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
  const photo = (await db.get("reviews", id))?.photo;
  await db.remove("reviews", id);
  if (photo) await removeUpload(photo);
  await kv.del(`review:edit:${id}`).catch(() => {});
}

/** Reviews the site may show: published ones, newest first. */
export async function publishedReviews(): Promise<Review[]> {
  return (await db.list("reviews")).filter((r) => r.status === "published").sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt));
}

export type PublicReview = Pick<Review, "id" | "rating" | "name" | "text" | "photo" | "reply" | "createdAt" | "demo">;

/** Only the fields a public page needs (no contact, no source, no locale). */
export const toPublic = (r: Review): PublicReview => ({ id: r.id, rating: r.rating, name: r.name, text: r.text, createdAt: r.createdAt, ...(r.photo ? { photo: r.photo } : {}), ...(r.reply ? { reply: r.reply } : {}), ...(r.demo ? { demo: true } : {}) });

/** Average and count of the site's own published reviews. Sample rows from the seed are not guests: they never count. */
export function reviewStats(list: Pick<Review, "rating" | "demo">[]): { count: number; average: number } {
  const real = list.filter((r) => !r.demo);
  return { count: real.length, average: real.length ? real.reduce((s, r) => s + r.rating, 0) / real.length : 0 };
}
