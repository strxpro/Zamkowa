import "server-only";
/**
 * "Czy smakowało?": one e-mail per order, a while after the food reached the guest.
 *
 * Who gets it: an order delivered or collected (never a cancelled one), with an e-mail, not a sample
 * from the seed, in the language the guest ordered in. When: `followupDue()` in lib/followup-rule.ts
 * (two hours later, before midnight, never at night). Once: the order keeps `followup` and a kv lock
 * stops two clocks sending the same mail. A guest who already rated the order on the tracking page
 * is not asked again.
 *
 * What wakes it: the clock (/api/cron/tick every 10 minutes, or /api/cron/followups on its own) and,
 * so it also works where no clock is set up, the polls that run anyway: the tracking page and the
 * staff screen call `followupsSoon()`, which does the work at most once every 5 minutes.
 */
import { db, kv } from "./db";
import { tie } from "./fill";
import { followupDue, followupQuestion, orderDishes, quietHours } from "./followup-rule";
import type { Locale } from "./i18n";
import { cta, p, sendMail, small, stars } from "./mail";
import { abs } from "./site";
import type { MenuCategory, MenuItem, Order } from "./types";

/** a follow-up that missed its moment by more than this (the clock was down) is not sent any more */
const STALE_MS = 12 * 3600_000;
/** the opportunistic runs: at most one per this many milliseconds */
const EVERY_MS = 5 * 60_000;

const L = <T,>(locale: Locale, pl: T, en: T, it: T): T => (locale === "en" ? en : locale === "it" ? it : pl);

/** When the order reached the guest: its last "delivered" / "picked up" (undefined while it has not). */
export function finishedAt(o: Order): string | undefined {
  if (o.status !== "delivered" && o.status !== "picked_up") return undefined;
  const h = [...o.history].reverse().find((x) => x.status === o.status);
  return h?.at ?? o.delivery?.deliveredAt ?? o.updatedAt;
}

/** Subject, headline and body of the mail; the stars and the button open the reviews page with this order. */
export function followupMail(order: Order, items: MenuItem[], categories: MenuCategory[]) {
  const l = order.locale;
  const question = followupQuestion(orderDishes(order.lines, items, categories, l), l);
  // t= ties the review to this order (the tracking token is already the guest's key to it)
  const page = (n?: number) => abs(`/${l}/opinie?z=${encodeURIComponent(order.code)}${n ? `&o=${n}` : ""}&t=${encodeURIComponent(order.token)}`);
  const body =
    p(L(l, `Dziękujemy za zamówienie ${order.code}. Dotknij gwiazdki i powiedz nam szczerze, jak było — tyle wystarczy.`, `Thanks for your order ${order.code}. Tap a star and tell us honestly how it was — that's all it takes.`, `Grazie per l'ordine ${order.code}. Tocca una stella e dicci sinceramente com'è andata: basta questo.`)) +
    stars(page, (n) => L(l, `${n} z 5`, `${n} of 5`, `${n} su 5`)) +
    cta(L(l, "Napisz kilka słów", "Write a few words", "Scrivi due righe"), page()) +
    small(L(l, "Coś poszło nie tak? Odpisz na tę wiadomość — trafi prosto do nas.", "Something not right? Just reply to this e-mail — it comes straight to us.", "Qualcosa non è andato? Rispondi a questa e-mail: arriva direttamente a noi."));
  // the headline wraps: a one-letter word ("z", "i") never ends a line there
  return { subject: question, title: tie(question), body };
}

/**
 * Send every follow-up whose moment has come. Safe to call from several places at once: each order
 * is taken by exactly one caller. Answers how many were sent and how many were settled without a mail.
 */
export async function sendDueFollowups(now: Date = new Date()): Promise<{ sent: number; skipped: number }> {
  const out = { sent: 0, skipped: 0 };
  // "never after midnight": nothing leaves between midnight and the morning hour
  if (quietHours(now)) return out;
  const since = new Date(now.getTime() - 3 * 86400_000).toISOString();
  const due = (await db.list("orders", { since })).filter((o) => {
    const done = !o.followup && !o.demo && o.customer.email ? finishedAt(o) : undefined;
    return done !== undefined && followupDue(done).getTime() <= now.getTime();
  });
  if (!due.length) return out;
  const [items, categories, reviews] = await Promise.all([db.list("items"), db.list("categories"), db.list("reviews", { since })]);
  for (const o of due) {
    const lock = `followup:${o.id}`;
    if (!(await kv.once(lock))) continue;
    const late = now.getTime() - followupDue(finishedAt(o)!).getTime() > STALE_MS;
    const rated = reviews.some((r) => r.orderId === o.id);
    const result = late ? "late" : rated ? "rated" : "sent";
    try {
      if (result === "sent") {
        await sendMail({ to: o.customer.email!, locale: o.locale, template: "order_followup", related: { type: "order", id: o.id }, ...followupMail(o, items, categories) });
        out.sent++;
      } else out.skipped++;
      await db.update("orders", o.id, (doc) => {
        doc.followup = { at: now.toISOString(), result };
      });
    } catch (e) {
      // one broken order must not stop the others; let the next run try this one again
      console.error("[followup]", o.code, e);
      await kv.del(lock).catch(() => {});
    }
  }
  return out;
}

let lastHere = 0;

/** The opportunistic run from a poll: does the work at most once every 5 minutes; never throws. */
export async function followupsSoon(): Promise<void> {
  const now = Date.now();
  if (now - lastHere < EVERY_MS) return;
  lastHere = now;
  try {
    // the same 5 minutes across servers (one key, overwritten: nothing piles up in kv)
    const last = (await kv.get<number>("followups:last")) ?? 0;
    if (now - last < EVERY_MS) return;
    await kv.set("followups:last", now);
    await sendDueFollowups(new Date(now));
  } catch (e) {
    console.error("[followup]", e);
  }
}
