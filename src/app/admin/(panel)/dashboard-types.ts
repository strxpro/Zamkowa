/** Shapes sent from the server to the dashboard (page props and GET /api/admin/dashboard). */
import type { Settings } from "@/lib/types";

export type DishLite = { id: string; name: string; price: number; from: boolean; image?: string; categoryId: string; featured: boolean };

export type TimelineKind = "order" | "reservation" | "review" | "tip" | "mail";
export type TimelineEntry = { id: string; kind: TimelineKind; at: string; title: string; text: string; href: string; demo: boolean };

export type DashboardData = {
  /** server clock (ISO) — the client formats "5 min temu" against it, so server and browser agree */
  now: string;
  /** restaurant-local calendar day and hour */
  today: string;
  hour: number;
  open: {
    open: boolean;
    /** "10:00–22:00", or null when the day is closed */
    hours: string | null;
    until?: string;
    closesInMin?: number;
    nextOpen?: { date: string; time: string };
    note?: string;
  };
  counts: { newOrders: number; activeOrders: number; reservationsToday: number; guestsToday: number; reservationsPending: number; reviewsPending: number; mailsUnread: number };
  switches: {
    ordersOnline: boolean;
    delayMin: number;
    reservationsOnline: boolean;
    notice: { active: boolean; text: string; tone: Settings["notice"]["tone"] };
  };
  daily: {
    mode: Settings["daily"]["mode"];
    pick: DishLite | null;
    /** what the automatic rotation serves on the next days */
    upcoming: { date: string; dish: DishLite }[];
  };
  numbers: {
    orders: number;
    revenue: number;
    ordersLastWeek: number;
    revenueLastWeek: number;
    /** last 14 days, oldest first, today last */
    days: { date: string; orders: number; revenue: number; views: number }[];
    tips: number;
    tipsCount: number;
    views: number;
    visitors: number;
  };
  timeline: TimelineEntry[];
  screenToken: string;
  hasDemo: boolean;
  /** a real AI key is configured, so texts written in Polish get translated on save */
  aiKeyed: boolean;
};
