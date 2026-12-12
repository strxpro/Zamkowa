import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { I18nProvider } from "@/components/i18n";
import { appLocale } from "@/lib/app-locale";
import { db } from "@/lib/db";
import { fill, getDict } from "@/lib/dict";
import { confirmOnlinePayment, trackView } from "@/lib/orders";
import { Tracker } from "./tracker";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string | string[]; paid?: string | string[] }> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ token }, q] = await Promise.all([params, searchParams]);
  const order = await db.find("orders", (o) => o.token === token);
  if (!order) return { title: "Zamkowa" };
  const d = getDict(await appLocale(q.lang, order.locale));
  return { title: `${fill(d.track.meta.title, { code: order.code })} · Zamkowa`, robots: { index: false, follow: false } };
}

/** The guest's live view of one order. The token in the URL is the only key: a wrong one is a 404. */
export default async function TrackPage({ params, searchParams }: Props) {
  const [{ token }, q] = await Promise.all([params, searchParams]);
  let order = await db.find("orders", (o) => o.token === token);
  if (!order) notFound();
  const paid = one(q.paid);
  // back from the payment page: verify with the provider before saying anything
  if (paid === "1") order = await confirmOnlinePayment(order);
  const locale = await appLocale(q.lang, order.locale);
  return (
    <I18nProvider locale={locale} d={getDict(locale)}>
      <Tracker token={token} initial={await trackView(order)} paid={paid === "1" || paid === "0" ? paid : undefined} />
    </I18nProvider>
  );
}
