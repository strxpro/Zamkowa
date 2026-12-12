/** Polish wording helpers for the dashboard (pure; used on the server render and in the browser). */
import { addDays, clock, local, longDate } from "@/lib/util";

/** 1 zamówienie · 2 zamówienia · 5 zamówień */
export const plural = (n: number, one: string, few: string, many: string) => {
  const d = n % 10;
  const h = n % 100;
  return n === 1 ? one : d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? few : many;
};

/** "przed chwilą" · "12 min temu" · "14:20" · "wczoraj 19:05" · "03.12, 19:05" — against the server's clock. */
export function ago(now: string, at: string): string {
  const min = Math.round((Date.parse(now) - Date.parse(at)) / 60000);
  if (min < 1) return "przed chwilą";
  if (min < 60) return `${min} min temu`;
  const today = local(now).date;
  const day = local(at).date;
  if (day === today) return clock(at);
  if (day === addDays(today, -1)) return `wczoraj ${clock(at)}`;
  return `${day.slice(8, 10)}.${day.slice(5, 7)}, ${clock(at)}`;
}

/** "dziś" · "jutro" · "niedziela" */
export const dayName = (today: string, date: string) => (date === today ? "dziś" : date === addDays(today, 1) ? "jutro" : longDate(date, "pl", { weekday: "long" }));

/** "sob.", "niedz." — short weekday of `date`, shown next to "tydzień temu". */
export const weekdayShort = (date: string) => longDate(date, "pl", { weekday: "short" });

export function greeting(hour: number): string {
  if (hour >= 4 && hour < 12) return "Dzień dobry";
  if (hour >= 12 && hour < 18) return "Miłego popołudnia";
  if (hour >= 18 && hour < 23) return "Dobry wieczór";
  return "Dobrej nocy";
}
