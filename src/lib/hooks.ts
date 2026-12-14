import "server-only";
/**
 * Domain events. Every part of the app that creates or changes an order, a reservation, a review
 * or a tip calls ONE function here; this file decides who hears about it:
 *   - the owner / staff on Telegram (with action buttons handled in lib/bot/handle.ts),
 *   - the guest by e-mail (in the language they used on the site),
 *   - the connected POS / screens (lib/pos.ts).
 * Nothing here throws: a failed notification must never break a guest's order.
 *
 * Telegram button payloads (callback_data, parsed by the bot):
 *   o:<orderId>:acc | rej | prep | rdy | go | done        r:<reservationId>:ok | no | seat
 *   v:<reviewId>:pub | hide | reply                        m:<mailId>:send | edit | skip
 *   p:<posEventId>:ok | no   (lib/pos.ts → applyPosEvent / rejectPosEvent)
 */
import { esc as tgEsc, notifyAdmins, type Button } from "./bot/telegram";
import { db } from "./db";
import type { Locale } from "./i18n";
import { cta, esc, p, rows, sendMail, small } from "./mail";
import { posEmit } from "./pos";
import { abs } from "./site";
import type { Mail, Order, OrderStatus, Reservation, ReservationStatus, Review, Tip } from "./types";
import { clock, longDate, money } from "./util";

const safe = async (label: string, fn: () => Promise<unknown>) => {
  try {
    await fn();
  } catch (e) {
    console.error(`[hooks] ${label}`, e);
  }
};

const L = <T,>(locale: Locale, pl: T, en: T, it: T): T => (locale === "en" ? en : locale === "it" ? it : pl);

/* ───────────────────────────── orders ───────────────────────────── */

const payLabel = (o: Order) => ({ cash: "gotówka", card_on_delivery: "karta przy odbiorze", online: o.payment.status === "paid" ? "opłacone online" : "online (nieopłacone)" })[o.payment.method];
const linesText = (o: Order) => o.lines.map((l) => `${l.qty}× ${l.name}${l.note ? ` (${l.note})` : ""}`).join("\n");
const whenText = (o: Order) => (o.when === "asap" ? "jak najszybciej" : `na ${clock(o.when)}`);

export async function orderCreated(order: Order) {
  await safe("order tg", async () => {
    const where = order.type === "delivery" ? `🛵 <b>Dostawa</b>: ${tgEsc(order.address?.street ?? "")}, ${tgEsc(order.address?.city ?? "")}${order.address?.note ? ` (${tgEsc(order.address.note)})` : ""}` : "🥡 <b>Odbiór osobisty</b>";
    const buttons: Button[][] = [
      [
        { text: "✅ Przyjmij", data: `o:${order.id}:acc` },
        { text: "❌ Odrzuć", data: `o:${order.id}:rej` },
      ],
    ];
    if (order.address?.lat && order.address.lng) buttons.push([{ text: "🗺 Mapa", url: `https://www.google.com/maps/search/?api=1&query=${order.address.lat},${order.address.lng}` }]);
    await notifyAdmins(
      `🔔 <b>Nowe zamówienie ${tgEsc(order.code)}</b> · ${money(order.total)}${order.tip ? ` (w tym napiwek dla kierowcy ${money(order.tip)})` : ""}\n${where}\n⏱ ${whenText(order)} · 💳 ${payLabel(order)}\n\n${tgEsc(linesText(order))}${order.note ? `\n\n📝 ${tgEsc(order.note)}` : ""}\n\n👤 ${tgEsc(order.customer.name)} · ${tgEsc(order.customer.phone)}`,
      buttons,
    );
  });
  await safe("order mail", async () => {
    if (!order.customer.email) return;
    const l = order.locale;
    await sendMail({
      to: order.customer.email,
      locale: l,
      template: "order_received",
      related: { type: "order", id: order.id },
      subject: L(l, `Zamówienie ${order.code} — mamy je!`, `Order ${order.code} — we've got it!`, `Ordine ${order.code} — ricevuto!`),
      title: L(l, "Mamy Twoje zamówienie", "We've got your order", "Abbiamo il tuo ordine"),
      body:
        p(L(l, `Dziękujemy, ${esc(order.customer.name)}! Kuchnia za chwilę potwierdzi czas.`, `Thank you, ${esc(order.customer.name)}! The kitchen will confirm the time in a moment.`, `Grazie, ${esc(order.customer.name)}! La cucina confermerà l'orario tra un attimo.`)) +
        rows([
          ...order.lines.map((x) => [`${x.qty}× ${x.name}`, money(x.unitPrice * x.qty, l)] as [string, string]),
          ...(order.packagingFee ? [[L(l, "Opakowania", "Packaging", "Imballaggi"), money(order.packagingFee, l)] as [string, string]] : []),
          ...(order.deliveryFee ? [[L(l, "Dostawa", "Delivery", "Consegna"), money(order.deliveryFee, l)] as [string, string]] : []),
          ...(order.tip ? [[L(l, "Napiwek dla kierowcy", "Tip for the driver", "Mancia per il corriere"), money(order.tip, l)] as [string, string]] : []),
          [L(l, "Razem", "Total", "Totale"), money(order.total, l)],
        ]) +
        cta(L(l, "Śledź zamówienie", "Track your order", "Segui l'ordine"), abs(`/track/${order.token}`)),
    });
  });
  await safe("order pos", () => posEmit("order.created", publicOrder(order)));
}

/** `by` = who made the change ("pos", "telegram", "driver:…"): a change that came from the till is not echoed back to it. */
export async function orderChanged(order: Order, prev: OrderStatus, by?: string) {
  if (order.status === prev) return;
  await safe("order mail", async () => {
    if (!order.customer.email) return;
    const l = order.locale;
    const track = abs(`/track/${order.token}`);
    const eta = order.promisedAt ? clock(order.promisedAt) : "";
    const msg: Partial<Record<OrderStatus, { subject: string; title: string; body: string; template: string }>> = {
      accepted: {
        template: "order_accepted",
        subject: L(l, `Zamówienie ${order.code} przyjęte${eta ? ` — będzie ok. ${eta}` : ""}`, `Order ${order.code} accepted${eta ? ` — ready around ${eta}` : ""}`, `Ordine ${order.code} accettato${eta ? ` — pronto verso le ${eta}` : ""}`),
        title: L(l, "Kuchnia już działa", "The kitchen is on it", "La cucina è al lavoro"),
        body:
          p(order.type === "delivery" ? L(l, `Przewidywany czas dostawy: <b>${eta}</b>.`, `Estimated delivery time: <b>${eta}</b>.`, `Consegna prevista: <b>${eta}</b>.`) : L(l, `Do odbioru około <b>${eta}</b>, ul. Zamkowa 5.`, `Ready for pickup around <b>${eta}</b>, ul. Zamkowa 5.`, `Pronto per il ritiro verso le <b>${eta}</b>, ul. Zamkowa 5.`)) +
          cta(L(l, "Śledź zamówienie", "Track your order", "Segui l'ordine"), track),
      },
      on_the_way: {
        template: "order_on_the_way",
        subject: L(l, `Zamówienie ${order.code} jedzie do Ciebie`, `Order ${order.code} is on its way`, `L'ordine ${order.code} è in arrivo`),
        title: L(l, "Kierowca wyruszył", "Your driver has set off", "Il corriere è partito"),
        body: p(L(l, "Na mapie zobaczysz, gdzie jest kierowca i ile minut zostało.", "The map shows where your driver is and how many minutes are left.", "Sulla mappa vedi dov'è il corriere e quanti minuti mancano.")) + cta(L(l, "Zobacz na mapie", "See it on the map", "Guarda sulla mappa"), track),
      },
      cancelled: {
        template: "order_cancelled",
        subject: L(l, `Zamówienie ${order.code} zostało anulowane`, `Order ${order.code} was cancelled`, `L'ordine ${order.code} è stato annullato`),
        title: L(l, "Zamówienie anulowane", "Order cancelled", "Ordine annullato"),
        body: p(L(l, "Przepraszamy — nie możemy teraz zrealizować tego zamówienia. Zadzwoń, jeśli chcesz ustalić inny termin.", "Sorry — we cannot fulfil this order right now. Call us if you would like another time.", "Ci dispiace: al momento non possiamo evadere l'ordine. Chiamaci per concordare un altro orario.")),
      },
    };
    // delivered / collected: no mail now — the tracking page says thank you on the spot, and the
    // "Czy smakowało?" e-mail follows two hours later (lib/followup.ts)
    const m = msg[order.status];
    if (m) await sendMail({ to: order.customer.email, locale: l, related: { type: "order", id: order.id }, ...m });
  });
  if (by !== "pos") await safe("order pos", () => posEmit("order.status", { id: order.id, code: order.code, status: order.status, prev, promisedAt: order.promisedAt, driverId: order.driverId }));
}

/** what leaves the building: no secrets (token) and no e-mail */
const publicOrder = (o: Order) => ({ id: o.id, code: o.code, type: o.type, status: o.status, lines: o.lines, subtotal: o.subtotal, deliveryFee: o.deliveryFee, packagingFee: o.packagingFee, tip: o.tip, total: o.total, payment: o.payment, customer: { name: o.customer.name, phone: o.customer.phone }, address: o.address, when: o.when, note: o.note, promisedAt: o.promisedAt, createdAt: o.createdAt });

/* ───────────────────────────── reservations ───────────────────────────── */

const resLine = (r: Reservation) => `${longDate(r.date)} · ${r.time} · ${r.guests} os.`;

export async function reservationCreated(r: Reservation) {
  await safe("res tg", async () => {
    const pending = r.status === "pending";
    // what staff call the tables ("5", "T3"), not their ids
    const tables = await db.list("tables");
    const labels = r.tableIds.map((id) => tables.find((t) => t.id === id)?.label ?? id);
    await notifyAdmins(
      `📅 <b>${pending ? "Prośba o rezerwację" : "Nowa rezerwacja"} ${tgEsc(r.code)}</b>\n${tgEsc(resLine(r))}${labels.length ? ` · stolik ${tgEsc(labels.join(", "))}` : ""}\n👤 ${tgEsc(r.name)} · ${tgEsc(r.phone)}${r.occasion ? `\n🎉 ${tgEsc(r.occasion)}` : ""}${r.note ? `\n📝 ${tgEsc(r.note)}` : ""}`,
      pending
        ? [
            [
              { text: "✅ Potwierdź", data: `r:${r.id}:ok` },
              { text: "❌ Odmów", data: `r:${r.id}:no` },
            ],
          ]
        : [[{ text: "❌ Odwołaj", data: `r:${r.id}:no` }]],
    );
  });
  await safe("res mail", () => reservationMail(r, r.status === "pending" ? "received" : "confirmed"));
  await safe("res pos", () => posEmit("reservation.created", publicRes(r)));
}

export async function reservationChanged(r: Reservation, prev: ReservationStatus, by?: string) {
  if (r.status === prev) return;
  if (r.status === "confirmed" && prev === "pending") await safe("res mail", () => reservationMail(r, "confirmed"));
  if (r.status === "cancelled") await safe("res mail", () => reservationMail(r, "cancelled"));
  if (by !== "pos") await safe("res pos", () => posEmit("reservation.status", { ...publicRes(r), prev }));
}

/** Sent by the clock (/api/cron/tick) a few hours before the visit. */
export const reservationReminder = (r: Reservation) => safe("res reminder", () => reservationMail(r, "reminder"));

async function reservationMail(r: Reservation, kind: "received" | "confirmed" | "cancelled" | "reminder") {
  if (!r.email) return;
  const l = r.locale;
  const when = `${longDate(r.date, l)}, ${r.time}`;
  const manage = abs(`/r/${r.token}`);
  const details = rows([
    [L(l, "Kiedy", "When", "Quando"), esc(when)],
    [L(l, "Liczba osób", "Guests", "Persone"), String(r.guests)],
    [L(l, "Numer rezerwacji", "Booking code", "Codice"), esc(r.code)],
    [L(l, "Gdzie", "Where", "Dove"), "Zamkowa, ul. Zamkowa 5, Skoczów"],
  ]);
  const t = {
    received: {
      subject: L(l, `Prośba o stolik ${r.code} — odezwiemy się`, `Table request ${r.code} — we'll be in touch`, `Richiesta tavolo ${r.code} — ti rispondiamo presto`),
      title: L(l, "Mamy Twoją prośbę", "We have your request", "Abbiamo la tua richiesta"),
      body: p(L(l, "Sprawdzamy salę i potwierdzimy rezerwację osobną wiadomością.", "We are checking the room and will confirm in a separate message.", "Controlliamo la sala e confermiamo con un altro messaggio.")) + details,
    },
    confirmed: {
      subject: L(l, `Stolik potwierdzony: ${when}`, `Table confirmed: ${when}`, `Tavolo confermato: ${when}`),
      title: L(l, "Stolik czeka", "Your table is waiting", "Il tavolo ti aspetta"),
      body: p(L(l, `Do zobaczenia, ${esc(r.name)}!`, `See you soon, ${esc(r.name)}!`, `A presto, ${esc(r.name)}!`)) + details + cta(L(l, "Zmień lub odwołaj", "Change or cancel", "Modifica o annulla"), manage) + small(L(l, "Stolik trzymamy 15 minut po umówionej godzinie.", "We hold the table for 15 minutes after the booked time.", "Teniamo il tavolo per 15 minuti dopo l'orario prenotato.")),
    },
    cancelled: {
      subject: L(l, `Rezerwacja ${r.code} odwołana`, `Booking ${r.code} cancelled`, `Prenotazione ${r.code} annullata`),
      title: L(l, "Rezerwacja odwołana", "Booking cancelled", "Prenotazione annullata"),
      body: p(L(l, "Stolik został zwolniony. Zapraszamy innym razem!", "The table has been released. We hope to see you another time!", "Il tavolo è stato liberato. Ti aspettiamo un'altra volta!")) + cta(L(l, "Zarezerwuj ponownie", "Book again", "Prenota di nuovo"), abs(`/${l}/rezerwacja`)),
    },
    reminder: {
      subject: L(l, `Przypomnienie: stolik dziś o ${r.time}`, `Reminder: your table today at ${r.time}`, `Promemoria: tavolo oggi alle ${r.time}`),
      title: L(l, "Do zobaczenia dziś", "See you today", "A più tardi"),
      body: p(L(l, "Przypominamy o Twojej rezerwacji.", "A quick reminder of your booking.", "Ti ricordiamo la tua prenotazione.")) + details + cta(L(l, "Nie dam rady — odwołaj", "Can't make it — cancel", "Non riesco — annulla"), manage),
    },
  }[kind];
  await sendMail({ to: r.email, locale: l, template: `reservation_${kind}`, related: { type: "reservation", id: r.id }, ...t });
}

const publicRes = (r: Reservation) => ({ id: r.id, code: r.code, date: r.date, time: r.time, durationMin: r.durationMin, guests: r.guests, tableIds: r.tableIds, name: r.name, phone: r.phone, status: r.status, note: r.note, occasion: r.occasion });

/* ───────────────────────────── reviews ───────────────────────────── */

/** A review picture as a full link: files of the local store are served by this site, Storage URLs are already absolute. */
const photoLink = (url: string) => (url.startsWith("/") ? abs(url) : url);

export async function reviewCreated(review: Review) {
  await safe("review tg", async () => {
    const stars = "★".repeat(review.rating) + "☆".repeat(5 - review.rating);
    const pending = review.status === "pending";
    await notifyAdmins(
      `${review.rating <= 3 ? "⚠️" : "⭐"} <b>Opinia ${stars}</b> — ${tgEsc(review.name || "anonim")}${review.orderCode ? ` · zamówienie ${tgEsc(review.orderCode)}` : ""}\n${tgEsc(review.text || "(bez komentarza)")}${review.contact ? `\n📮 ${tgEsc(review.contact)}` : ""}${review.photo ? `\n📷 Ze zdjęciem: ${tgEsc(photoLink(review.photo))}` : ""}\n\n${pending ? "Nie jest widoczna na stronie — czeka na Twoją decyzję." : "Jest już widoczna na stronie."}`,
      [
        pending ? [{ text: "✅ Opublikuj", data: `v:${review.id}:pub` }, { text: "🙈 Zostaw ukrytą", data: `v:${review.id}:hide` }] : [{ text: "🙈 Ukryj", data: `v:${review.id}:hide` }],
        [{ text: "💬 Odpowiedz", data: `v:${review.id}:reply` }],
      ],
    );
  });
}

/* ───────────────────────────── tips ───────────────────────────── */

export async function tipPaid(tip: Tip) {
  await safe("tip tg", async () => {
    const [staff, drivers, order] = await Promise.all([db.list("staff"), tip.driverId ? db.list("drivers") : [], tip.orderId ? db.get("orders", tip.orderId) : undefined]);
    const name = (id: string) => staff.find((x) => x.id === id)?.name ?? drivers.find((x) => x.id === id)?.name ?? "?";
    const who = tip.shares.map((s) => `${name(s.staffId)} ${money(s.amount)}`).join(" · ");
    // a tip from the tracking page: for whom and for which order
    const from = tip.orderId ? `\n${tip.driverId ? `🛵 dla kierowcy (${tgEsc(name(tip.driverId))})` : "🥡 dla zespołu"} · zamówienie ${tgEsc(order?.code ?? "?")}` : "";
    await notifyAdmins(`💸 <b>Napiwek ${money(tip.amount)}</b>${tip.rating ? ` · ${"★".repeat(tip.rating)}` : ""}${from}\n${tgEsc(who)}${tip.message ? `\n„${tgEsc(tip.message)}”` : ""}`);
  });
}

/* ───────────────────────────── mail ───────────────────────────── */

/** A new incoming e-mail was read and summarised by the AI (lib/bot/mailbox.ts): show it with the draft answer. */
export async function mailSummarised(mail: Mail) {
  await safe("mail tg", async () => {
    const buttons: Button[][] = mail.draft
      ? [
          [
            { text: "✉️ Wyślij odpowiedź", data: `m:${mail.id}:send` },
            { text: "✏️ Popraw", data: `m:${mail.id}:edit` },
          ],
          [{ text: "🗄 Bez odpowiedzi", data: `m:${mail.id}:skip` }],
        ]
      : [[{ text: "✏️ Odpowiedz", data: `m:${mail.id}:edit` }, { text: "🗄 OK", data: `m:${mail.id}:skip` }]];
    await notifyAdmins(`📬 <b>${tgEsc(mail.subject || "(bez tematu)")}</b>\nod: ${tgEsc(mail.from)}\n\n<b>W skrócie:</b> ${tgEsc(mail.summary ?? mail.text.slice(0, 300))}${mail.draft ? `\n\n<b>Proponowana odpowiedź:</b>\n<i>${tgEsc(mail.draft.slice(0, 1500))}</i>` : ""}`, buttons);
  });
}
