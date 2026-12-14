import "server-only";
/**
 * The Telegram side of the assistant: one update in, messages out.
 *
 *   text / voice / photo  → lib/bot/agent.ts (think → plan → ✅ → execute)
 *   buttons under notifications (lib/hooks.ts, lib/pos.ts, lib/bot/clock.ts):
 *     o:<orderId>:acc | eta<min> | prep | rdy | go | done | rej | rejyes | back
 *     r:<reservationId>:ok | no | noyes | seat | ns | fin | back
 *     v:<reviewId>:pub | hide | reply          m:<mailId>:send | edit | skip
 *     p:<posEventId>:ok | no
 *   buttons of this file: ok / fix / no:<planId> · undo:<snapshotId> · d:<draftId>:ok | ai | raw | no · x:await
 *
 * Nothing here throws: handleUpdate() always resolves, and returns a log of what was said (the
 * webhook shows it in development, where no Telegram is connected).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { ask } from "../ai";
import { db, kv, storeUpload } from "../db";
import { t } from "../i18n";
import { byOrder } from "../menu";
import { isOpenOrder, orderStatusLabel, setOrderStatus } from "../orders";
import { applyPosEvent, rejectPosEvent } from "../pos";
import { reservationStatusLabel, setReservationStatus } from "../reservations";
import { replyToReview, setReviewStatus } from "../reviews";
import { SITE_URL } from "../site";
import type { Mail, Order, OrderStatus, Reservation, ReservationStatus, Review, Table } from "../types";
import { clock, instant, local, longDate, money } from "../util";
import { execute, hasAiKey, itemsNamedIn, newId, notePlan, propose, remember, savePlan, takePlan, think, undo, world, type Proposal, type Thought } from "./agent";
import { ignoreMail, mailCategoryLabel, redraft, sendReply } from "./mailbox";
import { books, dayName, dayStats, plural, reservationLine, stars, tableLabels, todayText } from "./report";
import { admins, answer, botEnabled, download, edit, esc, send, tg, typing, type Button } from "./telegram";
import { canTranscribe, NO_VOICE_KEY, transcribe } from "./transcribe";

/* ───────────────────────── Telegram shapes ───────────────────────── */

type Msg = {
  message_id: number;
  from?: { id: number; first_name?: string; username?: string };
  chat: { id: number; type?: string };
  text?: string;
  caption?: string;
  voice?: { file_id: string };
  audio?: { file_id: string; file_name?: string };
  photo?: { file_id: string; width: number; height: number }[];
  document?: { file_id: string; file_name?: string; mime_type?: string };
};
type Tap = { id: string; from: { id: number }; data?: string; message?: { message_id: number; chat: { id: number }; text?: string } };
/** The parts of a Telegram update the bot uses. */
export type Update = { update_id: number; message?: Msg; callback_query?: Tap };

/* ───────────────────────── talking (and remembering what was said) ───────────────────────── */

export type Out = { kind: "send" | "edit" | "buttons" | "answer"; chat?: number; text?: string; buttons?: string[][] };
const trace = new AsyncLocalStorage<{ out: Out[]; trusted: boolean }>();
const note = (o: Out) => void trace.getStore()?.out.push(o);
const labels = (rows?: Button[][]) => (rows?.length ? rows.map((r) => r.map((b) => `${b.text} → ${b.data ?? b.url ?? ""}`)) : undefined);

async function say(chat: number, html: string, buttons?: Button[][]): Promise<void> {
  note({ kind: "send", chat, text: html, buttons: labels(buttons) });
  if (!botEnabled()) return;
  await send(chat, html, buttons).catch((e) => console.error("[bot] send", (e as Error).message));
}

/** Replace the tapped message (text + buttons); a new message when there is nothing to replace. */
async function redo(chat: number, msgId: number | undefined, html: string, buttons?: Button[][]): Promise<void> {
  if (!msgId) return say(chat, html, buttons);
  note({ kind: "edit", chat, text: html, buttons: labels(buttons) });
  if (botEnabled()) await edit(chat, msgId, html, buttons);
}

/** Swap only the buttons under a message (its text and formatting stay). */
async function setButtons(chat: number, msgId: number | undefined, rows: Button[][]): Promise<void> {
  note({ kind: "buttons", chat, buttons: labels(rows) ?? [] });
  if (!msgId || !botEnabled()) return;
  const inline_keyboard = rows.map((r) => r.map((b) => (b.url ? { text: b.text, url: b.url } : { text: b.text, callback_data: b.data ?? "-" })));
  await tg("editMessageReplyMarkup", { chat_id: chat, message_id: msgId, reply_markup: { inline_keyboard } }).catch(() => {});
}

/** The small toast over the tapped button. */
async function pop(q: Tap, text?: string): Promise<void> {
  note({ kind: "answer", text });
  if (botEnabled()) await answer(q.id, text?.slice(0, 190));
}

const busy = <T,>(chat: number, work: () => Promise<T>) => (botEnabled() ? typing(chat, work) : work());
const allowed = (chat: number, from?: number) => {
  if (trace.getStore()?.trusted) return true;
  const list = admins();
  return list.includes(chat) || (from !== undefined && list.includes(from));
};
/** a link Telegram accepts in a button (it refuses localhost) */
const siteLink = (path = "/") => (/^https:\/\//.test(SITE_URL) ? `${SITE_URL}${path}` : undefined);

/* ───────────────────────── texts ───────────────────────── */

const EXAMPLES = `<b>Spróbuj powiedzieć albo napisać:</b>
• „Margherita trzydziestka na 34, czterdziestka na 50”
• „Nie ma dziś carbonary” · „Carbonara wróciła”
• „Jutro zamykamy o 18, mamy imprezę”
• „Baner: kuchnia dziś do 20:00”
• „Wstrzymaj dostawy” · „Dolicz 20 minut do dostaw”
• „Przyjmij Z-318 na 45 minut” · „318 gotowe”
• „Stolik 5 zajęty na półtorej godziny”
• „Rezerwacja na sobotę, 19:00, 6 osób, Kowalski, 600 100 200”
• „Odpowiedz ładnie na ostatnią opinię”
• „Ile dziś zamówień?” · „Kto ma rezerwację na 19?”
• zdjęcie dania z podpisem „to jest Capricciosa”

/dzis — dzień w skrócie
/zamowienia · /rezerwacje · /menu
/cofnij — cofa ostatnią zmianę`;

const start = () => `👋 <b>Cześć! Jestem asystentem Zamkowej.</b>
Pisz albo nagrywaj głosówki — zmieniam stronę od ręki. Zanim ruszę menu, godziny, teksty, opinie albo pocztę, pokażę plan i poczekam na ✅. Zamówienia i stoliki ogarniam od razu.

${EXAMPLES}${hasAiKey() ? "" : "\n\n⚠️ Nie mam jeszcze klucza AI, więc poleceń „własnymi słowami” na razie nie rozumiem. Darmowy GROQ_API_KEY (console.groq.com) włącza je razem z głosówkami. Przyciski i komendy działają już teraz."}`;

const aiDown = () =>
  hasAiKey()
    ? "😕 AI teraz nie odpowiada. Spróbuj jeszcze raz za chwilę — przyciski i komendy (/dzis, /zamowienia, /rezerwacje, /menu) działają normalnie."
    : "😕 Nie mam jeszcze klucza AI, więc nie rozumiem poleceń pisanych własnymi słowami. Dodaj GROQ_API_KEY (darmowy, console.groq.com → API Keys) w ustawieniach serwera — od razu zaczną też działać głosówki. Przyciski i komendy (/dzis, /zamowienia, /rezerwacje, /menu) działają bez niego.";

/* ───────────────────────── cards: one message per order / reservation / review / mail ───────────────────────── */

const ORDER_ICON: Record<OrderStatus, string> = { new: "🔔", accepted: "✅", preparing: "👨‍🍳", ready: "🍽", on_the_way: "🛵", delivered: "🏁", picked_up: "🏁", cancelled: "❌" };
const PAY: Record<Order["payment"]["method"], string> = { cash: "gotówka", card_on_delivery: "karta przy odbiorze", online: "online" };

function orderCard(o: Order): string {
  const where = o.type === "delivery" ? `🛵 ${esc(o.address?.street ?? "")}, ${esc(o.address?.city ?? "")}${o.address?.note ? ` (${esc(o.address.note)})` : ""}` : "🥡 Odbiór osobisty";
  const promise = o.promisedAt && isOpenOrder(o) ? ` · na ok. <b>${clock(o.promisedAt)}</b>` : "";
  const paid = o.payment.method === "online" ? (o.payment.status === "paid" ? "opłacone online" : "online, nieopłacone") : PAY[o.payment.method];
  return `${ORDER_ICON[o.status]} <b>${esc(o.code)}</b> · ${orderStatusLabel[o.status]}${promise} · ${money(o.total)}${o.tip ? ` (w tym napiwek ${money(o.tip)})` : ""}\n${where}\n💳 ${paid}\n\n${esc(o.lines.map((l) => `${l.qty}× ${l.name}${l.note ? ` (${l.note})` : ""}`).join("\n"))}${o.note ? `\n\n📝 ${esc(o.note)}` : ""}\n\n👤 ${esc(o.customer.name)} · ${esc(o.customer.phone)}`;
}

function orderButtons(o: Order): Button[][] {
  const b = (text: string, op: string): Button => ({ text, data: `o:${o.id}:${op}` });
  const map: Button[] = o.status !== "delivered" && o.status !== "cancelled" && o.address?.lat && o.address.lng ? [{ text: "🗺 Mapa", url: `https://www.google.com/maps/search/?api=1&query=${o.address.lat},${o.address.lng}` }] : [];
  switch (o.status) {
    case "new":
      return [[b("✅ Przyjmij", "acc"), b("❌ Odrzuć", "rej")], ...(map.length ? [map] : [])];
    case "accepted":
      return [[b("👨‍🍳 W kuchni", "prep"), b("🍽 Gotowe", "rdy")], [b("❌ Anuluj", "rej"), ...map]];
    case "preparing":
      return [[b("🍽 Gotowe", "rdy")], [b("❌ Anuluj", "rej"), ...map]];
    case "ready":
      return [[o.type === "delivery" ? b("🛵 W drodze", "go") : b("🥡 Odebrane", "done")], ...(map.length ? [map] : [])];
    case "on_the_way":
      return [[b("🏁 Dostarczone", "done"), ...map]];
    default:
      return [];
  }
}

const etaButtons = (o: Order): Button[][] => [[30, 45, 60, 90].map((m) => ({ text: `${m} min`, data: `o:${o.id}:eta${m}` })), [{ text: "↩️ Wróć", data: `o:${o.id}:back` }]];

const RES_ICON: Record<ReservationStatus, string> = { pending: "⏳", confirmed: "📅", seated: "🪑", completed: "✅", cancelled: "❌", no_show: "🚫" };

function reservationCard(r: Reservation, tables: Table[]): string {
  return `${RES_ICON[r.status]} <b>${esc(r.code)}</b> · ${reservationStatusLabel[r.status]}\n${esc(dayName(r.date))} · <b>${r.time}</b> · ${r.guests} os.${r.tableIds.length ? ` · stolik ${esc(tableLabels(r.tableIds, tables))}` : ""}\n👤 ${esc(r.name)}${r.phone ? ` · ${esc(r.phone)}` : ""}${r.occasion ? `\n🎉 ${esc(r.occasion)}` : ""}${r.note ? `\n📝 ${esc(r.note)}` : ""}`;
}

function reservationButtons(r: Reservation): Button[][] {
  const b = (text: string, op: string): Button => ({ text, data: `r:${r.id}:${op}` });
  const started = instant(r.date, r.time).getTime() <= Date.now() + 30 * 60_000;
  switch (r.status) {
    case "pending":
      return [[b("✅ Potwierdź", "ok"), b("❌ Odmów", "no")]];
    case "confirmed":
      return started ? [[b("🪑 Są przy stoliku", "seat"), b("🚫 Nie przyszli", "ns")], [b("❌ Odwołaj", "no")]] : [[b("❌ Odwołaj", "no")]];
    case "seated":
      return [[b("✅ Wyszli — zwolnij stolik", "fin")]];
    default:
      return [];
  }
}

function reviewCard(r: Review): string {
  const state = r.status === "published" ? "✅ Widoczna na stronie." : r.status === "hidden" ? "🙈 Ukryta — na stronie jej nie ma." : "⏳ Czeka na Twoją decyzję (na stronie jej nie widać).";
  return `${r.rating <= 3 ? "⚠️" : "⭐"} <b>Opinia ${stars(r.rating)}</b> — ${esc(r.name || "anonim")}\n${esc(r.text || "(bez komentarza)")}${r.contact ? `\n📮 ${esc(r.contact)}` : ""}${r.photo ? `\n📷 Ze zdjęciem: ${esc(r.photo.startsWith("/") ? `${SITE_URL}${r.photo}` : r.photo)}` : ""}\n\n${state}${r.reply ? `\n💬 Twoja odpowiedź: „${esc(r.reply.text)}”` : ""}`;
}

function reviewButtons(r: Review): Button[][] {
  const b = (text: string, op: string): Button => ({ text, data: `v:${r.id}:${op}` });
  return [r.status === "published" ? [b("🙈 Ukryj", "hide")] : r.status === "hidden" ? [b("✅ Opublikuj", "pub")] : [b("✅ Opublikuj", "pub"), b("🙈 Zostaw ukrytą", "hide")], [b(r.reply ? "💬 Zmień odpowiedź" : "💬 Odpowiedz", "reply")]];
}

function mailCard(m: Mail, footer = ""): string {
  return `📬 <b>${esc(m.subject || "(bez tematu)")}</b>\nod: ${esc(m.from)}${m.category ? ` · ${mailCategoryLabel[m.category]}` : ""}\n\n<b>W skrócie:</b> ${esc(m.summary ?? m.text.slice(0, 300))}${m.draft ? `\n\n<b>${m.status === "replied" ? "Odpowiedź" : "Proponowana odpowiedź"}:</b>\n<i>${esc(m.draft.slice(0, 1800))}</i>` : ""}${footer ? `\n\n${footer}` : ""}`;
}

const mailButtons = (m: Mail): Button[][] =>
  m.draft
    ? [
        [
          { text: "✉️ Wyślij odpowiedź", data: `m:${m.id}:send` },
          { text: "✏️ Popraw", data: `m:${m.id}:edit` },
        ],
        [{ text: "🗄 Bez odpowiedzi", data: `m:${m.id}:skip` }],
      ]
    : [
        [
          { text: "✏️ Odpowiedz", data: `m:${m.id}:edit` },
          { text: "🗄 OK", data: `m:${m.id}:skip` },
        ],
      ];

/* ───────────────────────── small state between messages ───────────────────────── */

/** the next message of this chat is an answer to something (30 minutes) */
type Awaiting = { kind: "review" | "mail"; id: string; at: number };
/** a photo that still needs a dish (15 minutes) */
type PendingPhoto = { url: string; at: number };
/** the owner's reply to a review, shown before it goes public */
type Draft = { reviewId: string; text: string; raw: string; at: number };

const awaitKey = (chat: number) => `bot:await:${chat}`;
const photoKey = (chat: number) => `bot:photo:${chat}`;
const draftKey = (id: string) => `bot:draft:${id}`;
const cancelRow: Button[][] = [[{ text: "❌ Anuluj", data: "x:await" }]];

/* ───────────────────────── entry ───────────────────────── */

/**
 * Handle one update. Never throws; returns what the bot said (shown by the webhook in development).
 * `trusted` skips the admin check — the webhook sets it only for local test runs (development, no
 * admin configured), never for a real Telegram update.
 */
export async function handleUpdate(u: Update, opts: { trusted?: boolean } = {}): Promise<Out[]> {
  const out: Out[] = [];
  await trace.run({ out, trusted: Boolean(opts.trusted) }, async () => {
    try {
      if (u.callback_query) await onButton(u.callback_query);
      else if (u.message) await onMessage(u.message);
    } catch (e) {
      console.error("[bot] update", u.update_id, e);
      const chat = u.message?.chat.id ?? u.callback_query?.message?.chat.id ?? u.callback_query?.from.id;
      const from = u.message?.from?.id ?? u.callback_query?.from.id;
      if (chat !== undefined && allowed(chat, from)) await say(chat, `😕 Coś poszło nie tak: ${esc(String((e as Error).message ?? e)).slice(0, 300)}\nSpróbuj jeszcze raz.`).catch(() => {});
    }
  });
  return out;
}

/* ───────────────────────── messages ───────────────────────── */

async function onMessage(m: Msg) {
  const chat = m.chat.id;
  const typed = (m.text ?? "").trim();
  const cmd = typed.startsWith("/") ? typed.split(/\s+/)[0].split("@")[0].toLowerCase() : "";

  if (!allowed(chat, m.from?.id)) {
    // strangers get one polite line (their chat id lets the owner whitelist them), at most once a day
    if (cmd === "/start" || cmd === "/id" || (await kv.once(`once:${local().date}:stranger:${chat}`).catch(() => false)))
      await say(chat, `👋 Dzień dobry! To prywatny asystent restauracji Zamkowa i rozmawia tylko z jej zespołem. ID tej rozmowy: <code>${chat}</code> — właścicielka może je dopisać w ADMIN_TELEGRAM_ID.`);
    return;
  }

  if (cmd) return onCommand(chat, cmd);

  let text = (m.text ?? m.caption ?? "").trim();
  let photo: string | undefined;

  if (m.voice || m.audio) {
    if (!canTranscribe()) return say(chat, `🎙 ${NO_VOICE_KEY}`);
    let file: Awaited<ReturnType<typeof download>>;
    try {
      file = await busy(chat, () => download((m.voice ?? m.audio)!.file_id));
    } catch (e) {
      console.error("[bot] voice", (e as Error).message);
      return say(chat, "🎙 Nie udało mi się pobrać nagrania — wyślij je jeszcze raz albo napisz.");
    }
    try {
      text = await busy(chat, () => transcribe(file.bytes, m.voice ? "voice.ogg" : (m.audio?.file_name ?? "audio.mp3")));
    } catch (e) {
      // transcribe() explains itself in Polish (no key, nothing heard, service busy)
      return say(chat, `🎙 ${esc((e as Error).message).slice(0, 400)}`);
    }
    // echo what was heard, so a misheard dish or number is caught before anything changes
    await say(chat, `🎙 <i>${esc(text)}</i>`);
  }

  const image = m.photo?.length ? m.photo[m.photo.length - 1].file_id : m.document?.mime_type?.startsWith("image/") ? m.document.file_id : undefined;
  if (image) {
    try {
      const file = await busy(chat, () => download(image));
      const ext = (file.path.match(/\.(jpe?g|png|webp)$/i)?.[1] ?? "jpg").toLowerCase().replace("jpeg", "jpg");
      photo = await storeUpload(new File([file.bytes], `telegram-${Date.now()}.${ext}`, { type: ext === "jpg" ? "image/jpeg" : `image/${ext}` }), "dishes");
    } catch (e) {
      console.error("[bot] photo", (e as Error).message);
      return say(chat, "😕 Nie udało mi się pobrać zdjęcia — wyślij je jeszcze raz.");
    }
    await kv.set(photoKey(chat), { url: photo, at: Date.now() } satisfies PendingPhoto);
    if (!text) return say(chat, "🖼 Mam zdjęcie. Do którego dania je wstawić? Napisz albo powiedz nazwę.");
  } else if (m.document) {
    return say(chat, "📎 Plików jeszcze nie czytam. Zdjęcie dania wyślij jako zdjęcie, a resztę po prostu napisz albo nagraj.");
  }
  if (!text) return say(chat, "Rozumiem tekst, głosówki i zdjęcia dań. Napisz albo nagraj, co zmienić — /pomoc pokaże przykłady.");

  // an answer the bot asked for: the reply to a review, or what to write back to an e-mail
  const waiting = photo ? null : await kv.get<Awaiting>(awaitKey(chat));
  if (waiting) {
    await kv.del(awaitKey(chat));
    if (Date.now() - waiting.at < 30 * 60_000) return waiting.kind === "review" ? reviewDraft(chat, waiting.id, text) : mailRedraft(chat, waiting.id, text);
  }

  // a photo sent a moment ago that still waits for its dish
  if (!photo) {
    const pending = await kv.get<PendingPhoto>(photoKey(chat));
    if (pending && Date.now() - pending.at < 15 * 60_000) photo = pending.url;
  }

  let thought: Thought | undefined;
  try {
    thought = await busy(chat, () => think(text, chat, { photo: Boolean(photo) }));
  } catch (e) {
    console.error("[bot] think", (e as Error).message);
    // a photo whose caption names exactly one dish needs no AI
    if (photo) {
      const hits = itemsNamedIn(await world(), text);
      if (hits.length === 1) thought = { reply: "", actions: [{ type: "item.photo", id: hits[0].id }], rejected: [], by: "local" };
    }
    if (!thought) return say(chat, aiDown());
  }
  await present(chat, text, await propose(thought), photo);
}

const planButtons = (id: string): Button[][] => [
  [
    { text: "✅ Zrób", data: `ok:${id}` },
    { text: "✏️ Popraw", data: `fix:${id}` },
    { text: "❌ Anuluj", data: `no:${id}` },
  ],
];
const planText = (lines: string[]) => `<b>Zmienię:</b>\n${lines.map(esc).join("\n")}`;

/** Answer, apply at once (harmless operations) or show the plan with ✅ / ✏️ / ❌. */
async function present(chat: number, said: string, p: Proposal, photo?: string) {
  const problems = p.problems.map((x) => `⚠️ ${esc(x)}`).join("\n");
  if (!p.actions.length) {
    await remember(chat, said, p.reply, []);
    return say(chat, [esc(p.reply), problems].filter(Boolean).join("\n\n") || "Nie wiem, co z tym zrobić — powiedz to inaczej albo zajrzyj do /pomoc.");
  }
  const usesPhoto = p.actions.some((a) => a.type === "item.photo");
  if (photo) await kv.del(photoKey(chat));

  if (p.instant) {
    const done = await busy(chat, () => execute(p.actions, { chat, lines: p.lines }));
    await remember(chat, said, p.reply, p.actions, "applied");
    return say(chat, [done.notes.map(esc).join("\n") || esc(p.reply) || "✅ Zrobione.", problems].filter(Boolean).join("\n\n"), done.undoId ? [[{ text: "↩️ Cofnij", data: `undo:${done.undoId}` }]] : undefined);
  }

  const plan = await savePlan({ chat: String(chat), actions: p.actions, lines: p.lines, reply: p.reply, photo: usesPhoto ? photo : undefined });
  await remember(chat, said, p.reply, p.actions, "waiting");
  await say(chat, [esc(p.reply), planText(p.lines), problems].filter(Boolean).join("\n\n"), planButtons(plan.id));
}

/* ───────────────────────── commands ───────────────────────── */

async function onCommand(chat: number, cmd: string) {
  switch (cmd) {
    case "/start":
      return say(chat, start());
    case "/pomoc":
    case "/help":
      return say(chat, `${EXAMPLES}\n\nMenu, godziny, teksty, opinie i e-maile zmieniam dopiero po ✅. Zamówienia i stoliki — od razu.`);
    case "/id":
      return say(chat, `ID tej rozmowy: <code>${chat}</code>`);
    case "/dzis":
    case "/dzisiaj":
      return say(chat, todayText(await books()));
    case "/zamowienia":
      return showOrders(chat);
    case "/rezerwacje":
      return showReservations(chat);
    case "/menu":
      return showMenu(chat);
    case "/cofnij":
      return say(chat, esc(await undo(chat)));
    case "/anuluj":
      await kv.del(awaitKey(chat));
      await kv.del(photoKey(chat));
      return say(chat, "OK, nic nie robię.");
    default:
      return say(chat, `Nie znam komendy ${esc(cmd)}. Znam: /dzis, /zamowienia, /rezerwacje, /menu, /cofnij, /pomoc.`);
  }
}

async function showOrders(chat: number) {
  const open = (await db.list("orders", { since: new Date(Date.now() - 3 * 86400_000).toISOString() })).filter(isOpenOrder).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!open.length) return say(chat, "🧾 Nie ma teraz otwartych zamówień.");
  for (const o of open.slice(0, 8)) await say(chat, orderCard(o), orderButtons(o));
  if (open.length > 8) await say(chat, `…i jeszcze ${open.length - 8}. Resztę widać w panelu → Zamówienia.`);
}

async function showReservations(chat: number) {
  const b = await books();
  const s = dayStats(b);
  const block = (title: string, list: Reservation[]) => (list.length ? `<b>${title}: ${list.length}</b> · ${list.reduce((n, r) => n + r.guests, 0)} os.\n${list.map((r) => esc(reservationLine(r, b.tables))).join("\n")}` : `<b>${title}:</b> brak`);
  await say(chat, `📅 ${block(`Dziś — ${esc(longDate(s.date))}`, s.reservations.today)}\n\n${block("Jutro", s.reservations.tomorrow)}`);
  for (const r of s.reservations.pending.slice(0, 5)) await say(chat, reservationCard(r, b.tables), reservationButtons(r));
}

async function showMenu(chat: number) {
  const w = await world();
  const blocks = [...w.categories].sort(byOrder).flatMap((c) => {
    const list = w.items.filter((i) => i.categoryId === c.id).sort(byOrder);
    if (!list.length) return [];
    const rows = list.map((i) => `${i.available ? "" : "🚫 "}${esc(t(i.name, "pl"))} — ${i.variants?.length ? i.variants.map((v) => money(v.price).replace(/\s*zł$/, "")).join(" / ") + " zł" : money(i.price)}`);
    return [`<b>${esc(t(c.name, "pl"))}</b>${c.hidden ? " (ukryta)" : ""}\n${rows.join("\n")}`];
  });
  const off = w.items.filter((i) => !i.available).length;
  blocks.push(off ? `🚫 = chwilowo wyłączone (${off}). Powiedz np. „włącz carbonarę”.` : "Wszystko jest w sprzedaży. Powiedz np. „nie ma dziś carbonary”, żeby coś wyłączyć.");
  // Telegram cuts a message at 4096 characters: send category blocks in a few messages
  let chunk = "";
  for (const b of blocks) {
    if (chunk && chunk.length + b.length > 3500) {
      await say(chat, chunk);
      chunk = "";
    }
    chunk += (chunk ? "\n\n" : "") + b;
  }
  if (chunk) await say(chat, chunk);
}

/* ───────────────────────── buttons ───────────────────────── */

async function onButton(q: Tap) {
  const chat = q.message?.chat.id ?? q.from.id;
  const msgId = q.message?.message_id;
  if (!allowed(chat, q.from.id)) return pop(q, "To prywatny bot restauracji.");
  const [kind, id = "", op = ""] = (q.data ?? "").split(":");
  switch (kind) {
    case "ok":
    case "no":
    case "fix":
      return onPlan(q, chat, msgId, kind, id);
    case "undo": {
      await pop(q, "Cofam…");
      await setButtons(chat, msgId, []);
      return say(chat, esc(await undo(chat, id || undefined)));
    }
    case "o":
      return onOrder(q, chat, msgId, id, op);
    case "r":
      return onReservation(q, chat, msgId, id, op);
    case "v":
      return onReview(q, chat, msgId, id, op);
    case "m":
      return onMail(q, chat, msgId, id, op);
    case "p":
      return onPos(q, chat, msgId, id, op);
    case "d":
      return onDraft(q, chat, msgId, id, op);
    case "x":
      await kv.del(awaitKey(chat));
      await pop(q, "Anulowane");
      return redo(chat, msgId, "❌ Anulowane — nic nie wysłałem.");
    default:
      return pop(q);
  }
}

async function onPlan(q: Tap, chat: number, msgId: number | undefined, kind: "ok" | "no" | "fix", id: string) {
  const plan = await takePlan(id);
  if (!plan) {
    await pop(q, "⏱ Ten plan wygasł — powtórz polecenie.");
    return redo(chat, msgId, "⏱ Ten plan wygasł — powiedz to jeszcze raz.");
  }
  const body = planText(plan.lines);
  if (kind === "no") {
    await notePlan(chat, "cancelled");
    await pop(q, "Anulowane");
    return redo(chat, msgId, `${body}\n\n❌ Anulowane — nic nie zmieniłem.`);
  }
  if (kind === "fix") {
    if (plan.photo) await kv.set(photoKey(chat), { url: plan.photo, at: Date.now() } satisfies PendingPhoto);
    await notePlan(chat, "correcting");
    await pop(q, "Słucham ✍️");
    return redo(chat, msgId, `${body}\n\n✏️ Co zmienić? Napisz albo nagraj poprawkę — pokażę nowy plan.`);
  }
  await pop(q, "Robię…");
  await redo(chat, msgId, `${body}\n\n⏳ Robię…`);
  const done = await busy(chat, () => execute(plan.actions, { chat, photo: plan.photo, lines: plan.lines }));
  await notePlan(chat, "applied");
  const ok = plan.actions.length - done.failed;
  const head = done.failed === 0 ? "✅ Zrobione — strona jest już zaktualizowana." : ok ? `⚠️ Zrobione częściowo (${ok} z ${plan.actions.length}).` : "⚠️ Nie udało się — nic się nie zmieniło.";
  const link = siteLink("/pl/menu");
  const buttons: Button[] = [...(done.undoId ? [{ text: "↩️ Cofnij", data: `undo:${done.undoId}` }] : []), ...(link && ok ? [{ text: "🌐 Zobacz", url: link }] : [])];
  await redo(chat, msgId, `${body}\n\n${head}${done.notes.length ? `\n${done.notes.map(esc).join("\n")}` : ""}`, buttons.length ? [buttons] : undefined);
}

async function onOrder(q: Tap, chat: number, msgId: number | undefined, id: string, op: string) {
  const order = await db.get("orders", id);
  if (!order) {
    await pop(q, "Nie ma już tego zamówienia.");
    return setButtons(chat, msgId, []);
  }
  if (op === "back") {
    await pop(q);
    return setButtons(chat, msgId, orderButtons(order));
  }
  if (op === "acc") {
    if (order.status !== "new") {
      await pop(q, `${order.code} ma już status: ${orderStatusLabel[order.status]}.`);
      return redo(chat, msgId, orderCard(order), orderButtons(order));
    }
    await pop(q, "Za ile minut będzie u klienta?");
    return setButtons(chat, msgId, etaButtons(order));
  }
  if (op === "rej") {
    await pop(q, "Na pewno? Klient dostanie wiadomość o anulowaniu.");
    return setButtons(chat, msgId, [
      [
        { text: "❗ Tak, anuluj zamówienie", data: `o:${id}:rejyes` },
        { text: "↩️ Nie", data: `o:${id}:back` },
      ],
    ]);
  }
  const eta = op.match(/^eta(\d{1,3})$/);
  const to: OrderStatus | undefined = eta ? "accepted" : op === "prep" ? "preparing" : op === "rdy" ? "ready" : op === "go" ? "on_the_way" : op === "done" ? (order.type === "pickup" ? "picked_up" : "delivered") : op === "rejyes" ? "cancelled" : undefined;
  if (!to) return pop(q);
  const r = await setOrderStatus(order.id, to, { by: "telegram", ...(eta ? { etaMin: Number(eta[1]) } : {}) });
  if ("error" in r) {
    await pop(q, r.error);
    return redo(chat, msgId, orderCard(order), orderButtons(order));
  }
  await pop(q, `${r.code}: ${orderStatusLabel[r.status]}${eta ? ` · ${eta[1]} min` : ""}`);
  await redo(chat, msgId, orderCard(r), orderButtons(r));
}

async function onReservation(q: Tap, chat: number, msgId: number | undefined, id: string, op: string) {
  const [res, tables] = await Promise.all([db.get("reservations", id), db.list("tables")]);
  if (!res) {
    await pop(q, "Nie ma już tej rezerwacji.");
    return setButtons(chat, msgId, []);
  }
  if (op === "back") {
    await pop(q);
    return setButtons(chat, msgId, reservationButtons(res));
  }
  if (op === "no") {
    await pop(q, res.email ? "Na pewno? Gość dostanie e-mail o odwołaniu." : "Na pewno?");
    return setButtons(chat, msgId, [
      [
        { text: res.status === "pending" ? "❗ Tak, odmów" : "❗ Tak, odwołaj", data: `r:${id}:noyes` },
        { text: "↩️ Nie", data: `r:${id}:back` },
      ],
    ]);
  }
  const to: ReservationStatus | undefined = op === "ok" ? "confirmed" : op === "noyes" ? "cancelled" : op === "seat" ? "seated" : op === "ns" ? "no_show" : op === "fin" ? "completed" : undefined;
  if (!to) return pop(q);
  if (["completed", "cancelled", "no_show"].includes(res.status) && res.status !== to) {
    await pop(q, `${res.code} jest już: ${reservationStatusLabel[res.status]}.`);
    return redo(chat, msgId, reservationCard(res, tables), reservationButtons(res));
  }
  const r = await setReservationStatus(res.id, to, "telegram");
  if ("error" in r) return pop(q, r.error);
  await pop(q, `${r.code}: ${reservationStatusLabel[r.status]}`);
  await redo(chat, msgId, reservationCard(r, tables), reservationButtons(r));
}

async function onReview(q: Tap, chat: number, msgId: number | undefined, id: string, op: string) {
  const review = await db.get("reviews", id);
  if (!review) {
    await pop(q, "Nie ma już tej opinii.");
    return setButtons(chat, msgId, []);
  }
  if (op === "reply") {
    await kv.set(awaitKey(chat), { kind: "review", id, at: Date.now() } satisfies Awaiting);
    await pop(q, "Słucham ✍️");
    return say(chat, `💬 Napisz albo nagraj odpowiedź dla: <b>${esc(review.name || "anonim")}</b> (${stars(review.rating)}). Pokażę ją przed publikacją — mogę ją też wygładzić.`, cancelRow);
  }
  if (op !== "pub" && op !== "hide") return pop(q);
  const r = await setReviewStatus(id, op === "pub" ? "published" : "hidden");
  if ("error" in r) return pop(q, r.error);
  await pop(q, op === "pub" ? "Opublikowana ✓" : "Ukryta");
  await redo(chat, msgId, reviewCard(r), reviewButtons(r));
}

/** The owner's words for a review reply → shown first, published on ✅ (✨ polishes them). */
async function reviewDraft(chat: number, reviewId: string, text: string) {
  const review = await db.get("reviews", reviewId);
  if (!review) return say(chat, "Nie ma już tej opinii.");
  const key = newId();
  await kv.set(draftKey(key), { reviewId, text, raw: text, at: Date.now() } satisfies Draft);
  await say(chat, draftText(review, text), draftButtons(key, false));
}

const draftText = (r: Review, text: string) => `💬 <b>Odpowiedź pod opinią ${stars(r.rating)}</b> (${esc(r.name || "anonim")}):\n\n<i>${esc(text)}</i>${r.status === "published" ? "" : "\n\n(Opinia nie jest opublikowana — odpowiedź pokaże się razem z nią.)"}`;
const draftButtons = (key: string, polished: boolean): Button[][] => [
  [{ text: "✅ Opublikuj odpowiedź", data: `d:${key}:ok` }],
  [polished ? { text: "↩️ Wróć do moich słów", data: `d:${key}:raw` } : { text: "✨ Wygładź (AI)", data: `d:${key}:ai` }, { text: "❌ Anuluj", data: `d:${key}:no` }],
];

async function onDraft(q: Tap, chat: number, msgId: number | undefined, key: string, op: string) {
  const d = await kv.get<Draft>(draftKey(key));
  const review = d ? await db.get("reviews", d.reviewId) : undefined;
  if (!d || !review || Date.now() - d.at > 24 * 3600_000) {
    await pop(q, "⏱ Wygasło");
    return redo(chat, msgId, "⏱ Ta odpowiedź wygasła — kliknij „Odpowiedz” pod opinią jeszcze raz.");
  }
  if (op === "no") {
    await kv.del(draftKey(key));
    await pop(q, "Anulowane");
    return redo(chat, msgId, "❌ Anulowane — odpowiedź nie została opublikowana.");
  }
  if (op === "raw") {
    await kv.set(draftKey(key), { ...d, text: d.raw } satisfies Draft);
    await pop(q);
    return redo(chat, msgId, draftText(review, d.raw), draftButtons(key, false));
  }
  if (op === "ai") {
    await pop(q, "Wygładzam…");
    try {
      const { text } = await busy(chat, () =>
        ask(
          [
            {
              role: "system",
              content: `You polish a restaurant owner's public reply to a guest review (Restauracja Zamkowa, Skoczów). Keep her meaning, facts and warmth; fix grammar and dictation mistakes; 1–4 natural sentences; write in the language of the review (${review.locale}); no signature, no hashtags, no new promises. Answer with the reply text only.`,
            },
            { role: "user", content: `REVIEW (${review.rating}/5, ${review.name}): ${review.text}\n\nOWNER'S REPLY: ${d.raw}` },
          ],
          { maxTokens: 500 },
        ),
      );
      const polished = text.trim().replace(/^["„”]+|["„”]+$/g, "");
      if (!polished) throw new Error("empty");
      await kv.set(draftKey(key), { ...d, text: polished } satisfies Draft);
      return redo(chat, msgId, draftText(review, polished), draftButtons(key, true));
    } catch {
      return say(chat, "😕 AI teraz nie odpowiada — możesz opublikować swoje słowa bez zmian albo spróbować za chwilę.");
    }
  }
  if (op !== "ok") return pop(q);
  await kv.del(draftKey(key));
  const r = await replyToReview(d.reviewId, d.text);
  if ("error" in r) return pop(q, r.error);
  await pop(q, r.status === "published" ? "Opublikowana ✓" : "Zapisana ✓");
  await redo(chat, msgId, `✅ <b>Odpowiedź ${r.status === "published" ? "jest na stronie" : "zapisana"}</b> — pod opinią ${stars(r.rating)} (${esc(r.name || "anonim")}):\n\n<i>${esc(d.text)}</i>`);
}

async function onMail(q: Tap, chat: number, msgId: number | undefined, id: string, op: string) {
  const mail = await db.get("mails", id);
  if (!mail || mail.direction !== "in") {
    await pop(q, "Nie ma już tej wiadomości.");
    return setButtons(chat, msgId, []);
  }
  if (op === "edit") {
    await kv.set(awaitKey(chat), { kind: "mail", id, at: Date.now() } satisfies Awaiting);
    await pop(q, "Słucham ✍️");
    return say(chat, `✏️ Napisz albo nagraj, co odpisać: <b>${esc(mail.from)}</b>. Mogą to być wskazówki („napisz, że sala jest wolna, zadatek 200 zł”) albo cała odpowiedź — pokażę ją przed wysłaniem.`, cancelRow);
  }
  if (op === "skip") {
    const r = await ignoreMail(id);
    if ("error" in r) return pop(q, r.error);
    await pop(q, "Bez odpowiedzi");
    return redo(chat, msgId, mailCard({ ...r, draft: undefined }, "🗄 Zostawione bez odpowiedzi."));
  }
  if (op !== "send") return pop(q);
  if (mail.status === "replied") {
    await pop(q, "Na tę wiadomość już odpowiedziano.");
    return redo(chat, msgId, mailCard(mail, "✅ Odpowiedź została już wysłana."));
  }
  await pop(q, "Wysyłam…");
  const r = await busy(chat, () => sendReply(id));
  if ("error" in r) {
    await say(chat, `⚠️ ${esc(r.error)}`);
    return;
  }
  await redo(chat, msgId, mailCard(r.mail, r.status === "sent" ? `✅ ${esc(r.ok)}` : `⚠️ ${esc(r.ok)}`));
}

/** After ✏️ under an e-mail: the owner's words become the new draft, shown again with the same buttons. */
async function mailRedraft(chat: number, id: string, words: string) {
  const r = await busy(chat, () => redraft(id, words));
  if ("error" in r) return say(chat, `⚠️ ${esc(r.error)}`);
  await say(chat, mailCard(r.mail, r.ai ? "" : "ℹ️ AI teraz nie odpowiada — wstawiłem Twoje słowa bez zmian."), mailButtons(r.mail));
}

async function onPos(q: Tap, chat: number, msgId: number | undefined, id: string, op: string) {
  if (op !== "ok" && op !== "no") return pop(q);
  const event = await db.get("posEvents", id);
  const r = op === "ok" ? await applyPosEvent(id) : await rejectPosEvent(id);
  const text = "error" in r ? r.error : r.ok;
  await pop(q, text);
  const head = event?.summary ? `🖥 <b>Kasa:</b> ${esc(event.summary)}` : `🖥 ${esc(q.message?.text ?? "Zmiana dla kasy")}`;
  await redo(chat, msgId, `${head}\n\n${"error" in r ? "⚠️" : op === "ok" ? "✅" : "🚫"} ${esc(op === "no" && !("error" in r) ? "Nie wysłano do kasy." : text)}`);
}

/** How many things wait for the owner — used by the panel's connection page next to the bot's status. */
export async function waitingCount(): Promise<string> {
  const s = dayStats(await books());
  const n = s.orders.open.filter((o) => o.status === "new").length + s.reservations.pending.length + s.reviews.pending.length + s.mails.waiting.length;
  return n ? `${n} ${plural(n, "rzecz czeka", "rzeczy czekają", "rzeczy czeka")} na decyzję` : "nic nie czeka na decyzję";
}
