import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { I18nProvider } from "@/components/i18n";
import { byLabel, joinLabels } from "@/components/floor/logic";
import { appLocale } from "@/lib/app-locale";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { occasionLabel } from "@/lib/dict/reserve";
import { guestCanCancel } from "@/lib/reservations";
import { Manage, type ManageView } from "./manage";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string | string[] }> };

const find = (token: string) => (token.length >= 12 ? db.find("reservations", (r) => r.token === token) : Promise.resolve(undefined));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ token }, q] = await Promise.all([params, searchParams]);
  const r = await find(token);
  if (!r) return { title: "Zamkowa" };
  const d = getDict(await appLocale(q.lang, r.locale));
  return { title: `${d.reserve.manage.eyebrow} ${r.code} · Zamkowa`, robots: { index: false, follow: false } };
}

/** The guest's own page of one booking. The token in the URL is the only key: a wrong one is a 404. */
export default async function ReservationPage({ params, searchParams }: Props) {
  const [{ token }, q] = await Promise.all([params, searchParams]);
  const r = await find(token);
  if (!r) notFound();
  const [locale, settings, tables] = await Promise.all([appLocale(q.lang, r.locale), db.settings(), db.list("tables")]);
  const d = getDict(locale, settings.texts);
  const labels = tables
    .filter((t) => r.tableIds.includes(t.id))
    .sort(byLabel)
    .map((t) => t.label);
  const view: ManageView = {
    token: r.token,
    code: r.code,
    status: r.status,
    date: r.date,
    time: r.time,
    guests: r.guests,
    name: r.name,
    tables: joinLabels(labels, d.reserve.and),
    note: r.note,
    occasion: r.occasion ? occasionLabel(r.occasion, locale) : undefined,
    hasEmail: !!r.email,
    canCancel: guestCanCancel(r),
    phone: settings.contact.phone,
    address: `${settings.contact.street}, ${settings.contact.postal} ${settings.contact.city}`,
    mapsUrl: settings.contact.mapsUrl,
  };
  return (
    <I18nProvider locale={locale} d={d}>
      <Manage view={view} />
    </I18nProvider>
  );
}
