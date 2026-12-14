import "server-only";
/**
 * The clock. `GET /api/cron/tick` calls tick() every ~10 minutes (GitHub Actions, Vercel Cron, any
 * pinger; each message to the bot knocks too). Every job is idempotent — `kv.once` keys carry the
 * date, so two clocks knocking at the same minute still send one reminder, one report.
 */
import { db, kv } from "../db";
import { sendDueFollowups } from "../followup";
import { reservationReminder } from "../hooks";
import { mailReady } from "../mail";
import { addDays, instant, local, money } from "../util";
import { books, eveningReport, morningBrief, tableLabels } from "./report";
import { botEnabled, esc, notifyAdmins } from "./telegram";

const MIN = 60_000;
/** restaurant-local minutes of the day when the two daily messages go out */
const MORNING = 9 * 60 + 30;
const MORNING_END = 12 * 60;
const EVENING = 21 * 60 + 45;

export type TickResult = {
  at: string;
  by: string;
  /** reminder e-mails sent to guests */
  reminders: number;
  /** Telegram nudges sent (0 when no bot is connected — `due` still counts what was found) */
  noShows: number;
  staleOrders: number;
  due: { noShows: number; staleOrders: number };
  tablesFreed: number;
  noticeExpired: boolean;
  morning: boolean;
  report: boolean;
  /** "Czy smakowało?" e-mails sent to guests (lib/followup.ts) */
  followups?: number;
  ms: number;
};

export const TICK_KEY = "cfg:tick";
export const lastTick = () => kv.get<TickResult>(TICK_KEY).catch(() => null);

/** When does a stored `notice.until` end? ISO instant, or a bare "HH:mm" meaning today. */
function untilMs(until: string, today: string): number {
  if (/^\d{1,2}:\d{2}$/.test(until)) return instant(today, until.padStart(5, "0")).getTime();
  const ms = Date.parse(until);
  return Number.isFinite(ms) ? ms : Infinity;
}

export async function tick(by = "?", opts: { now?: Date } = {}): Promise<TickResult> {
  const started = Date.now();
  const now = opts.now ?? new Date();
  const here = local(now);
  const bot = botEnabled();
  const out: TickResult = { at: new Date().toISOString(), by, reminders: 0, noShows: 0, staleOrders: 0, due: { noShows: 0, staleOrders: 0 }, tablesFreed: 0, noticeExpired: false, morning: false, report: false, ms: 0 };
  const safe = async (label: string, job: () => Promise<void>) => {
    try {
      await job();
    } catch (e) {
      console.error(`[clock] ${label}`, e);
    }
  };

  const [settings, reservations, tables] = await Promise.all([db.settings(), db.list("reservations"), db.list("tables")]);

  // 1. guests: "see you today" e-mail a few hours before the visit, once
  await safe("reminders", async () => {
    const ahead = Math.max(0, settings.reservations.reminderHours) * 3600_000;
    for (const r of reservations) {
      if (r.status !== "confirmed" || r.remindedAt || !r.email) continue;
      const start = instant(r.date, r.time).getTime();
      if (start <= now.getTime() || start - now.getTime() > ahead) continue;
      // booked a moment ago: the confirmation is still fresh, a reminder on top would be noise
      if (now.getTime() - Date.parse(r.createdAt) < 60 * MIN) continue;
      // sample rows carry made-up addresses: never really e-mail them
      if (r.demo && mailReady()) continue;
      if (!(await kv.once(`once:${here.date}:remind:${r.id}`))) continue;
      await reservationReminder(r);
      await db.update("reservations", r.id, (d) => {
        d.remindedAt = now.toISOString();
      });
      out.reminders++;
    }
  });

  // 2. owner: a confirmed booking 30 minutes late and nobody seated
  await safe("no-shows", async () => {
    for (const r of reservations) {
      if (r.status !== "confirmed") continue;
      const late = now.getTime() - instant(r.date, r.time).getTime();
      if (late < 30 * MIN || late > 4 * 60 * MIN) continue;
      out.due.noShows++;
      if (!bot || !(await kv.once(`once:${here.date}:noshow:${r.id}`))) continue;
      await notifyAdmins(`🪑 <b>${esc(r.code)}</b> — rezerwacja na ${r.time}, ${r.guests} os. (${esc(r.name)}${r.tableIds.length ? `, stolik ${esc(tableLabels(r.tableIds, tables))}` : ""}).\nMinęło ${Math.round(late / MIN)} min. Goście dotarli?`, [
        [
          { text: "🪑 Są przy stoliku", data: `r:${r.id}:seat` },
          { text: "🚫 Nie przyszli", data: `r:${r.id}:ns` },
        ],
      ]);
      out.noShows++;
    }
  });

  // 3. owner: an order nobody accepted for 4 minutes
  await safe("stale orders", async () => {
    const orders = await db.list("orders", { since: new Date(now.getTime() - 6 * 60 * MIN).toISOString() });
    for (const o of orders) {
      const waited = now.getTime() - Date.parse(o.createdAt);
      if (o.status !== "new" || waited < 4 * MIN) continue;
      out.due.staleOrders++;
      if (!bot || !(await kv.once(`once:${here.date}:stale:${o.id}`))) continue;
      await notifyAdmins(
        `⏰⏰ <b>Zamówienie ${esc(o.code)} czeka już ${Math.round(waited / MIN)} min!</b>\n${o.type === "delivery" ? "🛵 dostawa" : "🥡 odbiór"} · ${money(o.total)} · ${esc(o.customer.name)} · ${esc(o.customer.phone)}\n${esc(o.lines.map((l) => `${l.qty}× ${l.name}`).join(", "))}\n\nKlient patrzy na ekran i czeka na potwierdzenie.`,
        [
          [
            { text: "✅ Przyjmij", data: `o:${o.id}:acc` },
            { text: "❌ Odrzuć", data: `o:${o.id}:rej` },
          ],
        ],
      );
      out.staleOrders++;
    }
  });

  // 4. floor: live states that ran out go back to free
  await safe("tables", async () => {
    for (const tb of tables) {
      if (tb.live === "free" || !tb.liveUntil || Date.parse(tb.liveUntil) > now.getTime()) continue;
      await db.update("tables", tb.id, (d) => {
        d.live = "free";
        delete d.liveUntil;
        delete d.liveNote;
      });
      out.tablesFreed++;
    }
  });

  // 5. site: a banner with an end time comes down by itself
  await safe("notice", async () => {
    const n = settings.notice;
    if (!n.active || !n.until || untilMs(n.until, here.date) > now.getTime()) return;
    await db.updateSettings((s) => {
      s.notice.active = false;
      delete s.notice.until;
    });
    out.noticeExpired = true;
  });

  // 6. owner: morning brief (~9:30) and evening report (~21:45), once a day each
  if (bot) {
    await safe("morning", async () => {
      if (here.minutes < MORNING || here.minutes >= MORNING_END || !(await kv.once(`once:${here.date}:morning`))) return;
      await notifyAdmins(morningBrief(await books(), here.date));
      out.morning = true;
    });
    await safe("report", async () => {
      if (here.minutes < EVENING || !(await kv.once(`once:${here.date}:report`))) return;
      await notifyAdmins(eveningReport(await books(), here.date));
      out.report = true;
    });
  }

  // 8. guests: "Czy smakowało?" two hours after the food came (never at night), once per order
  await safe("followups", async () => {
    out.followups = (await sendDueFollowups(now)).sent;
  });

  // 7. housekeeping, once a day: dated keys and finished conversations
  await safe("prune", async () => {
    if (!(await kv.once(`once:${here.date}:prune`))) return;
    const stamp = (daysAgo: number) => (now.getTime() - daysAgo * 86400_000).toString(36).padStart(9, "0");
    await kv.prune("once:", `once:${addDays(here.date, -3)}`);
    await kv.prune("tgu:", `tgu:${addDays(here.date, -2)}`);
    await kv.prune("bot:plan:", `bot:plan:${stamp(2)}`);
    await kv.prune("bot:draft:", `bot:draft:${stamp(2)}`);
  });

  out.ms = Date.now() - started;
  await kv.set(TICK_KEY, out).catch(() => {});
  return out;
}
