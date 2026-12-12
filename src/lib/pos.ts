import "server-only";
import crypto from "node:crypto";
import { db } from "./db";
import type { MenuItem, PosEvent, Settings, TableLive } from "./types";
import { clock, uid } from "./util";

/**
 * POS / screens integration. The vendor of the restaurant's till is unknown, so this is a generic,
 * documented, signed HTTP API (panel → Integracje → "Dokumentacja dla serwisanta kasy").
 *
 * OUT  When Integracje has a webhook URL, every important change is POSTed there as
 *        { type, at, data }   with header  x-signature: hex(HMAC-SHA256(secret, rawBody))
 *      and logged in `posEvents` (panel → Integracje → Dziennik). Never throws, never blocks a guest.
 *      Operational events go at once (order.*, reservation.*, table.status); changes of CONTENT
 *      made by the owner (menu, hours) wait for one more ✅ — posQueue().
 * IN   /api/pos/* (posGuard): x-api-key, optional x-signature over the raw body. Table status is
 *      applied at once; menu changes wait for the owner's ✅ while `requireConfirm` is on.
 */
export const sign = (secret: string, body: string) => crypto.createHmac("sha256", secret).update(body).digest("hex");

/** Constant-time comparison of two secrets of any length. */
export const safeEqual = (a: string, b: string) => crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(), crypto.createHash("sha256").update(b).digest());

type Pos = Settings["integrations"]["pos"];

async function deliver(pos: Pos, type: string, data: unknown): Promise<PosEvent> {
  const at = new Date().toISOString();
  const body = JSON.stringify({ type, at, data });
  let status: PosEvent["status"] = "failed";
  let note: string | undefined;
  try {
    const res = await fetch(pos.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-signature": sign(pos.secret, body), "x-source": "zamkowa" },
      body,
      signal: AbortSignal.timeout(8000),
    });
    status = res.ok ? "delivered" : "failed";
    if (!res.ok) note = `HTTP ${res.status}`;
  } catch (e) {
    note = (e as Error).message;
  }
  return db.save("posEvents", { id: uid(), at, direction: "out", type, payload: data, status, note });
}

export async function posEmit(type: string, data: unknown): Promise<void> {
  try {
    const { pos } = (await db.settings()).integrations;
    if (!pos.enabled || !pos.webhookUrl) return;
    await deliver(pos, type, data);
    void prune();
  } catch (e) {
    console.error("[pos] emit", e);
  }
}

/** Panel → "Wyślij testowe zdarzenie": works before the integration is switched on, so the address can be checked first. */
export async function posTest(): Promise<{ ok: string } | { error: string }> {
  const settings = await db.settings();
  const { pos } = settings.integrations;
  if (!pos.webhookUrl) return { error: "Najpierw wpisz adres webhooka kasy." };
  const event = await deliver(pos, "test.ping", { message: "Test połączenia z panelu Zamkowej", restaurant: settings.name });
  return event.status === "delivered" ? { ok: "Kasa odebrała testowe zdarzenie." } : { error: `Kasa nie odpowiedziała poprawnie (${event.note ?? "błąd"}).` };
}

/**
 * A change made on OUR side (panel, Telegram voice) that the POS should follow: menu price or
 * availability, opening hours. With `confirmOutgoing` (default) it is parked as a pending event and
 * the owner gets one more "send to the till?" prompt (panel → Integracje, Telegram button
 * `p:<eventId>:ok|no`); otherwise it is sent at once. Does nothing while the POS is not connected.
 */
export async function posQueue(type: string, data: unknown, summary: string): Promise<void> {
  try {
    const { pos } = (await db.settings()).integrations;
    if (!pos.enabled || !pos.webhookUrl) return;
    if (pos.confirmOutgoing === false) return posEmit(type, data);
    const event: PosEvent = { id: uid(), at: new Date().toISOString(), direction: "out", type, payload: data, status: "pending", summary };
    await db.save("posEvents", event);
    const { notifyAdmins, esc } = await import("./bot/telegram");
    await notifyAdmins(`🖥 <b>Wysłać zmianę do kasy?</b>\n${esc(summary)}`, [
      [
        { text: "✅ Wyślij", data: `p:${event.id}:ok` },
        { text: "❌ Nie wysyłaj", data: `p:${event.id}:no` },
      ],
    ]).catch(() => {});
  } catch (e) {
    console.error("[pos] queue", e);
  }
}

/**
 * The owner said ✅ to a pending event. Outgoing → deliver it to the POS webhook;
 * incoming (a change the POS asked for while `requireConfirm` is on) → apply it to our data.
 */
export async function applyPosEvent(id: string): Promise<{ ok: string } | { error: string }> {
  const event = await db.get("posEvents", id);
  if (!event) return { error: "Nie ma takiego zdarzenia." };
  if (event.status !== "pending") return { error: "To zdarzenie zostało już obsłużone." };
  if (event.direction === "out") {
    const { pos } = (await db.settings()).integrations;
    if (!pos.enabled || !pos.webhookUrl) return { error: "Kasa nie jest połączona — włącz integrację i podaj adres webhooka." };
    await db.remove("posEvents", id);
    const sent = await deliver(pos, event.type, event.payload);
    if (event.summary) await db.update("posEvents", sent.id, (e) => void (e.summary = event.summary));
    return sent.status === "delivered" ? { ok: "Wysłano do kasy." } : { error: `Kasa nie przyjęła zmiany (${sent.note ?? "błąd"}). Zdarzenie jest w dzienniku.` };
  }
  const applied = await applyIncoming(event);
  await db.update("posEvents", id, (e) => {
    e.status = "error" in applied ? "failed" : "applied";
    if ("error" in applied) e.note = applied.error;
  });
  return applied;
}

export async function rejectPosEvent(id: string): Promise<{ ok: string } | { error: string }> {
  const event = await db.update("posEvents", id, (e) => {
    if (e.status === "pending") e.status = "rejected";
  });
  return event ? { ok: "Odrzucono." } : { error: "Nie ma takiego zdarzenia." };
}

/* ───────────────────────────── incoming changes ───────────────────────────── */

/** "32,00 zł" — the till's people read prices with grosze */
const zl = (grosze: number) => `${(grosze / 100).toFixed(2).replace(".", ",")} zł`;
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** One menu change after we matched it to our own item: this is what gets stored and applied. */
export type MenuChange = { itemId: string; variantId?: string; label: string; available?: boolean; price?: number };
export type Skipped = { index: number; reason: string };

function matchItem(items: MenuItem[], ref: { itemId?: unknown; name?: unknown; variantId?: unknown }): { item: MenuItem; variantId?: string } | string {
  const variantId = typeof ref.variantId === "string" && ref.variantId ? ref.variantId : undefined;
  if (typeof ref.itemId === "string" && ref.itemId) {
    const item = items.find((i) => i.id === ref.itemId);
    if (!item) return `nie ma pozycji o id „${ref.itemId}”`;
    if (variantId && !item.variants?.some((v) => v.id === variantId)) return `pozycja „${item.name.pl}” nie ma wariantu „${variantId}”`;
    return { item, variantId };
  }
  if (typeof ref.name !== "string" || !ref.name.trim()) return "brak itemId i name";
  const wanted = norm(ref.name);
  const byName = items.filter((i) => [i.name.pl, i.name.en, i.name.it].some((n) => n && norm(n) === wanted));
  if (byName.length === 1) return { item: byName[0], variantId };
  if (byName.length > 1) return `nazwa „${ref.name}” pasuje do kilku pozycji — użyj itemId`;
  // "Margherita ø 40 cm" = item name + variant label
  const withVariant = items.flatMap((i) => (i.variants ?? []).filter((v) => norm(`${i.name.pl} ${v.label.pl ?? ""}`) === wanted).map((v) => ({ item: i, variantId: v.id })));
  if (withVariant.length === 1) return withVariant[0];
  return `nie znamy pozycji „${ref.name}”`;
}

/**
 * Match the till's `{ changes: [{ itemId | name, variantId?, available?, price? }] }` to our menu.
 * Returns the changes that would really change something, the ones we skipped (with the reason),
 * a one-line summary for the owner and whether a price moves by more than half (always confirmed).
 */
export async function resolveMenuChanges(input: unknown): Promise<{ changes: MenuChange[]; skipped: Skipped[]; summary: string; risky: boolean }> {
  const list = Array.isArray(input) ? input.slice(0, 300) : [];
  const items = await db.list("items");
  const changes: MenuChange[] = [];
  const skipped: Skipped[] = [];
  const parts: string[] = [];
  let risky = false;
  list.forEach((raw, index) => {
    if (!raw || typeof raw !== "object") return void skipped.push({ index, reason: "to nie jest obiekt" });
    const ref = raw as { itemId?: unknown; name?: unknown; variantId?: unknown; available?: unknown; price?: unknown };
    const m = matchItem(items, ref);
    if (typeof m === "string") return void skipped.push({ index, reason: m });
    const { item } = m;
    const variant = item.variants?.find((v) => v.id === m.variantId);
    const label = variant ? `${item.name.pl} ${variant.label.pl ?? ""}`.trim() : (item.name.pl ?? item.id);
    const change: MenuChange = { itemId: item.id, label, ...(variant ? { variantId: variant.id } : {}) };
    const said: string[] = [];
    if (ref.price !== undefined) {
      if (typeof ref.price !== "number" || !Number.isInteger(ref.price) || ref.price < 1 || ref.price > 1_000_00) return void skipped.push({ index, reason: "price musi być liczbą całkowitą groszy (1–100000)" });
      if (item.variants?.length && !variant) return void skipped.push({ index, reason: `pozycja „${item.name.pl}” ma warianty — podaj variantId` });
      const old = variant ? variant.price : item.price;
      if (old !== ref.price) {
        change.price = ref.price;
        said.push(`${zl(old)} → ${zl(ref.price)}`);
        if (ref.price > old * 1.5 || ref.price < old * 0.5) risky = true;
      }
    }
    if (ref.available !== undefined) {
      if (typeof ref.available !== "boolean") return void skipped.push({ index, reason: "available musi być true albo false" });
      if (item.available !== ref.available) {
        change.available = ref.available;
        said.push(ref.available ? "znów dostępna" : "niedostępna");
      }
    }
    if (!said.length) return void skipped.push({ index, reason: "bez zmian — u nas jest już tak samo" });
    changes.push(change);
    parts.push(`${label}: ${said.join(", ")}`);
  });
  return { changes, skipped, summary: parts.join("; "), risky };
}

export type TableChange = { id: string; status: TableLive; until?: string; note?: string };

/** Match `{ tables: [{ id | label, status, until?, note? }] }` to our tables. */
export async function resolveTableChanges(input: unknown): Promise<{ changes: TableChange[]; skipped: Skipped[]; summary: string }> {
  const list = Array.isArray(input) ? input.slice(0, 300) : [];
  const tables = await db.list("tables");
  const { untilInstant } = await import("./reservations");
  const changes: TableChange[] = [];
  const skipped: Skipped[] = [];
  const parts: string[] = [];
  const word: Record<TableLive, string> = { free: "wolny", occupied: "zajęty", blocked: "zablokowany" };
  list.forEach((raw, index) => {
    if (!raw || typeof raw !== "object") return void skipped.push({ index, reason: "to nie jest obiekt" });
    const ref = raw as { id?: unknown; label?: unknown; status?: unknown; until?: unknown; note?: unknown };
    const table = tables.find((t) => (typeof ref.id === "string" && t.id === ref.id) || (ref.label !== undefined && ref.id === undefined && norm(t.label) === norm(String(ref.label))));
    if (!table) return void skipped.push({ index, reason: `nie ma stolika „${String(ref.id ?? ref.label ?? "")}”` });
    if (ref.status !== "free" && ref.status !== "occupied" && ref.status !== "blocked") return void skipped.push({ index, reason: "status musi być free, occupied albo blocked" });
    let until: string | undefined;
    if (ref.until !== undefined && ref.until !== null && ref.status !== "free") {
      until = typeof ref.until === "string" ? untilInstant(ref.until) : undefined;
      if (!until) return void skipped.push({ index, reason: "until musi być datą ISO 8601 albo godziną HH:mm" });
    }
    const note = typeof ref.note === "string" && ref.note.trim() ? ref.note.trim().slice(0, 80) : undefined;
    changes.push({ id: table.id, status: ref.status, ...(until ? { until } : {}), ...(note ? { note } : {}) });
    parts.push(`stolik ${table.label}: ${word[ref.status]}${until ? ` do ${clock(until)}` : ""}`);
  });
  return { changes, skipped, summary: parts.join("; ") };
}

/** Apply one incoming POS change to our data (table status, menu availability / price). */
export async function applyIncoming(event: PosEvent): Promise<{ ok: string } | { error: string }> {
  try {
    const payload = (event.payload ?? {}) as { tables?: unknown; changes?: unknown };
    if (event.type === "table.status") {
      const { changes, summary } = await resolveTableChanges(payload.tables);
      if (!changes.length) return { error: "Zdarzenie nie zawiera żadnego znanego stolika." };
      const { setTableLive, freeTable } = await import("./reservations");
      for (const c of changes) {
        const r = c.status === "free" ? await freeTable(c.id, "pos") : await setTableLive(c.id, c.status, { until: c.until, note: c.note, by: "pos" });
        if ("error" in r) return r;
      }
      return { ok: `Sala zaktualizowana — ${summary}.` };
    }
    if (event.type === "menu.update") {
      // match again: the menu may have changed while the event waited for ✅
      const { changes, summary } = await resolveMenuChanges(payload.changes);
      if (!changes.length) return { error: "Nie ma już nic do zmiany — menu wygląda tak, jak chciała kasa." };
      const now = new Date().toISOString();
      for (const c of changes)
        await db.update("items", c.itemId, (item) => {
          if (c.available !== undefined) item.available = c.available;
          if (c.price !== undefined) {
            const variant = item.variants?.find((v) => v.id === c.variantId);
            if (variant) {
              variant.price = c.price;
              item.price = Math.min(...item.variants!.map((v) => v.price));
            } else item.price = c.price;
          }
          item.updatedAt = now;
        });
      return { ok: `Menu zaktualizowane — ${summary}.` };
    }
    return { error: `Typ zdarzenia „${event.type}” nie jest obsługiwany.` };
  } catch (e) {
    console.error("[pos] apply", e);
    return { error: (e as Error).message || "Nie udało się zastosować zmiany." };
  }
}

/* ───────────────────────────── /api/pos/* plumbing ───────────────────────────── */

export const posError = (status: number, error: string, message: string, extra: Record<string, unknown> = {}) => Response.json({ error, message, ...extra }, { status, headers: { "Cache-Control": "no-store" } });
export const posJson = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Gate of every /api/pos/* handler. Returns a ready 401 / 403 / 400 Response, or the settings and
 * the parsed body. `allowDisabled` lets GET /api/pos/ping answer before the integration is on.
 */
export async function posGuard(request: Request, opts: { allowDisabled?: boolean } = {}): Promise<Response | { settings: Settings; raw: string; body: unknown }> {
  const settings = await db.settings();
  const { pos } = settings.integrations;
  const key = request.headers.get("x-api-key") ?? "";
  if (!key || !pos.apiKey || !safeEqual(key, pos.apiKey)) return posError(401, "unauthorized", "Brak albo zły klucz w nagłówku x-api-key.");
  if (!pos.enabled && !opts.allowDisabled) return posError(403, "pos_disabled", "Integracja z kasą jest wyłączona w panelu restauracji (Integracje → Kasa / POS).");
  let raw = "";
  let body: unknown;
  if (request.method !== "GET" && request.method !== "HEAD") {
    raw = await request.text();
    const signature = request.headers.get("x-signature");
    if (signature !== null && !safeEqual(signature.trim().toLowerCase().replace(/^sha256=/, ""), sign(pos.secret, raw))) return posError(403, "bad_signature", "Nagłówek x-signature nie zgadza się z HMAC-SHA256(secret, treść żądania).");
    if (raw.trim()) {
      try {
        body = JSON.parse(raw);
      } catch {
        return posError(400, "bad_json", "Treść żądania nie jest poprawnym JSON-em.");
      }
    }
  }
  return { settings, raw, body };
}

/** One row in the journal for a call that changed (or tried to change) something. */
export async function posLog(type: string, payload: unknown, status: PosEvent["status"] = "applied", extra: { summary?: string; note?: string } = {}): Promise<PosEvent> {
  const event = await db.save("posEvents", { id: uid(), at: new Date().toISOString(), direction: "in", type, payload, status, ...(extra.summary ? { summary: extra.summary } : {}), ...(extra.note ? { note: extra.note } : {}) });
  void prune();
  return event;
}

/**
 * Journal entry for a read (GET). A till that polls every few seconds would bury everything else,
 * so reads of one kind share a single row per hour with a counter.
 */
export async function posRead(type: string, query?: Record<string, string>): Promise<void> {
  try {
    const at = new Date().toISOString();
    const id = `read:${type}:${at.slice(0, 13)}`;
    const row = await db.update("posEvents", id, (e) => {
      const n = ((e.payload as { calls?: number } | null)?.calls ?? 1) + 1;
      e.at = at;
      e.payload = { calls: n, ...(query && Object.keys(query).length ? { last: query } : {}) };
      e.note = `${n} odczytów w tej godzinie`;
    });
    if (!row) await db.save("posEvents", { id, at, direction: "in", type, payload: { calls: 1, ...(query && Object.keys(query).length ? { last: query } : {}) }, status: "applied" });
  } catch (e) {
    console.error("[pos] log", e);
  }
}

/** Keep the journal bounded: beyond 600 rows the oldest settled ones go (a few at a time). */
async function prune() {
  try {
    if (Math.random() > 0.08) return;
    const all = await db.list("posEvents");
    if (all.length <= 600) return;
    const old = all.filter((e) => e.status !== "pending").sort((a, b) => a.at.localeCompare(b.at)).slice(0, Math.min(40, all.length - 500));
    for (const e of old) await db.remove("posEvents", e.id);
  } catch {}
}

/** One sentence for the panel: is the till talking to us, are we talking to it. */
export function posStatusLine(pos: Pos, events: PosEvent[]): { tone: "ok" | "warn" | "muted" | "bad"; text: string } {
  if (!pos.enabled) return { tone: "muted", text: "Wyłączone — kasa nie ma dostępu, a my nic do niej nie wysyłamy." };
  const sorted = [...events].sort((a, b) => b.at.localeCompare(a.at));
  const lastIn = sorted.find((e) => e.direction === "in");
  const lastOut = sorted.find((e) => e.direction === "out" && e.status !== "pending");
  const ago = (iso: string) => {
    const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    return min < 1 ? "przed chwilą" : min < 60 ? `${min} min temu` : min < 1440 ? `${Math.round(min / 60)} godz. temu` : `${Math.round(min / 1440)} dni temu`;
  };
  const incoming = lastIn ? `Kasa odezwała się ${ago(lastIn.at)}.` : "Kasa jeszcze się nie odezwała.";
  if (!pos.webhookUrl) return { tone: lastIn ? "ok" : "warn", text: `Włączone w jedną stronę: kasa może czytać i zmieniać dane. ${incoming} Bez adresu webhooka nic do niej nie wysyłamy.` };
  if (lastOut?.status === "failed") return { tone: "bad", text: `Ostatnia wysyłka do kasy nie doszła (${lastOut.note ?? "błąd"}, ${ago(lastOut.at)}). ${incoming}` };
  const outgoing = lastOut ? `Ostatnia wysyłka do kasy: dostarczona ${ago(lastOut.at)}.` : "Do kasy nic jeszcze nie wysłaliśmy.";
  return { tone: lastIn || lastOut ? "ok" : "warn", text: `Połączone w obie strony. ${incoming} ${outgoing}` };
}
