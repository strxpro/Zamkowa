import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { I18nProvider } from "@/components/i18n";
import { appLocale } from "@/lib/app-locale";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { driverView } from "@/lib/orders";
import { DriverApp } from "./app";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kierowca · Zamkowa", robots: { index: false, follow: false }, appleWebApp: { capable: true, title: "Kierowca", statusBarStyle: "black-translucent" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, viewportFit: "cover", themeColor: "#1b191c" };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string | string[] }> };

/** The driver's phone app. The personal token in the link is the only login: unknown or switched off → 404. */
export default async function DriverPage({ params, searchParams }: Props) {
  const [{ token }, q] = await Promise.all([params, searchParams]);
  const driver = token.length >= 8 ? await db.find("drivers", (d) => d.token === token && d.active) : undefined;
  if (!driver) notFound();
  // Polish unless the driver's link says otherwise (?lang=en / it)
  const locale = await appLocale(q.lang, "pl");
  return (
    <I18nProvider locale={locale} d={getDict(locale)}>
      <DriverApp token={token} initial={await driverView(driver)} />
    </I18nProvider>
  );
}
