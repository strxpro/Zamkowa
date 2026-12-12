/** Opening hours logic — pure, usable on the server and in the browser. */
import type { DayHours, Settings } from "./types";
import { addDays, fromMin, local, toMin } from "./util";

export type DayState = { date: string; closed: boolean; open: string; close: string; note?: Settings["specialDays"][number]["note"] };

/** Hours that apply on a calendar date (a special day overrides the weekly plan). */
export function hoursOn(settings: Pick<Settings, "hours" | "specialDays">, date: string): DayState {
  const special = settings.specialDays.find((d) => d.date === date);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() as DayHours["day"];
  const base = settings.hours.find((h) => h.day === weekday);
  const closed = special?.closed ?? base?.closed ?? !base;
  return { date, closed: Boolean(closed), open: special?.open ?? base?.open ?? "00:00", close: special?.close ?? base?.close ?? "00:00", note: special?.note };
}

/** close may be past midnight ("01:00") → minutes continue past 1440 */
const span = (d: DayState) => {
  const open = toMin(d.open);
  let close = toMin(d.close);
  if (close <= open) close += 1440;
  return { open, close };
};

export type OpenState = {
  open: boolean;
  /** today's hours */
  today: DayState;
  /** when it closes (if open) or opens next (if closed): "22:00" + the date it refers to */
  until?: string;
  nextOpen?: { date: string; time: string };
  /** minutes until closing, when open */
  closesInMin?: number;
};

export function openState(settings: Pick<Settings, "hours" | "specialDays">, at: Date | number = Date.now()): OpenState {
  const now = local(at);
  const today = hoursOn(settings, now.date);
  // still inside yesterday's late hours?
  const y = hoursOn(settings, addDays(now.date, -1));
  if (!y.closed && span(y).close > 1440 && now.minutes < span(y).close - 1440) {
    return { open: true, today, until: fromMin(span(y).close), closesInMin: span(y).close - 1440 - now.minutes };
  }
  if (!today.closed) {
    const s = span(today);
    if (now.minutes >= s.open && now.minutes < s.close) return { open: true, today, until: today.close, closesInMin: s.close - now.minutes };
    if (now.minutes < s.open) return { open: false, today, nextOpen: { date: now.date, time: today.open } };
  }
  for (let i = 1; i <= 14; i++) {
    const d = hoursOn(settings, addDays(now.date, i));
    if (!d.closed) return { open: false, today, nextOpen: { date: d.date, time: d.open } };
  }
  return { open: false, today };
}

/** The seven days starting Monday, for the hours table (consecutive days with equal hours are NOT merged here). */
export function week(settings: Pick<Settings, "hours">): DayHours[] {
  return [1, 2, 3, 4, 5, 6, 0].map((day) => settings.hours.find((h) => h.day === day) ?? { day: day as DayHours["day"], open: "00:00", close: "00:00", closed: true });
}

/** Mon–Thu 10–22 · Fri–Sat 10–23 · Sun 12–22 → groups of consecutive days sharing the same hours. */
export function weekGroups(settings: Pick<Settings, "hours">): { from: DayHours["day"]; to: DayHours["day"]; open: string; close: string; closed: boolean }[] {
  const out: { from: DayHours["day"]; to: DayHours["day"]; open: string; close: string; closed: boolean }[] = [];
  for (const d of week(settings)) {
    const last = out[out.length - 1];
    if (last && last.open === d.open && last.close === d.close && last.closed === Boolean(d.closed)) last.to = d.day;
    else out.push({ from: d.day, to: d.day, open: d.open, close: d.close, closed: Boolean(d.closed) });
  }
  return out;
}
