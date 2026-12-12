/** Types and small helpers shared by the booking page's steps (browser-safe). */
import type { PlanTable, TableState } from "@/components/floor/logic";
import type { Locale } from "@/lib/i18n";
import type { ReservationStatus, Settings } from "@/lib/types";
import { longDate } from "@/lib/util";

export type BookTable = PlanTable & { minSeats: number };

/** The slice of the settings the booking page needs (nothing secret in it). */
export type BookingSettings = {
  reservations: Settings["reservations"];
  hours: Settings["hours"];
  specialDays: Settings["specialDays"];
  floor: Settings["floor"];
  phone: string;
};

export type SlotsResponse = { date: string; guests: number; closed: boolean; from: string | null; to: string | null; slots: { time: string; free: number }[] };
export type DaysResponse = { guests: number; days: { date: string; closed: boolean; slots: number; free: number }[] };
export type VisitResponse = { date: string; time: string; guests: number; state: Record<string, TableState>; suggested: string[]; joined: boolean; freeUntil: Record<string, string> };
export type LiveResponse = { state: Record<string, TableState>; updatedAt: string };

export type Booked = { code: string; token: string; status: ReservationStatus; date: string; time: string; guests: number; tableIds: string[]; tables: string; email: string | null };

export type Details = { name: string; phone: string; email: string; occasion: string; note: string };

/** "sob., 12 gru" */
export const shortDate = (date: string, locale: Locale) => longDate(date, locale, { weekday: "short", day: "numeric", month: "short" });

/** A guest needs a number we can call back: at least seven digits. */
export const phoneOk = (v: string) => v.replace(/\D/g, "").length >= 7;
export const emailOk = (v: string) => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
