import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { byLabel, minSeatsOf } from "@/components/floor/logic";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { isLocale, locales } from "@/lib/i18n";
import { Booking } from "./booking";
import type { BookTable, BookingSettings } from "./shared";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const d = getDict(locale, (await db.settings()).texts);
  return {
    title: d.reserve.meta.title,
    description: d.reserve.meta.description,
    alternates: { canonical: `/${locale}/rezerwacja`, languages: Object.fromEntries(locales.map((l) => [l, `/${l}/rezerwacja`])) },
  };
}

/** /pl/rezerwacja — three short steps on one screen: when + how many → your table on the plan → your details. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [settings, all] = await Promise.all([db.settings(), db.list("tables")]);
  const tables: BookTable[] = all
    .filter((t) => t.active)
    .sort(byLabel)
    .map((t) => ({ id: t.id, label: t.label, seats: t.seats, minSeats: minSeatsOf(t), zoneId: t.zoneId, shape: t.shape, x: t.x, y: t.y, w: t.w, h: t.h, rotation: t.rotation }));
  const config: BookingSettings = { reservations: settings.reservations, hours: settings.hours, specialDays: settings.specialDays, floor: settings.floor, phone: settings.contact.phone };
  return <Booking settings={config} tables={tables} />;
}
