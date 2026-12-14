import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { I18nProvider } from "@/components/i18n";
import { afterView } from "@/lib/after";
import { appLocale } from "@/lib/app-locale";
import { db, ephemeralStore } from "@/lib/db";
import { fill, getDict } from "@/lib/dict";
import { confirmOnlinePayment, trackView } from "@/lib/orders";
import { confirmCheckout, failTip } from "@/lib/tips";
import { TrackLater } from "./track-later";
import { Tracker } from "./tracker";

export const dynamic = "force-dynamic";

type Q = string | string[] | undefined;
type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: Q; paid?: Q; tip?: Q; tipCancelled?: Q; session_id?: Q }> };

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
  if (!order) {
    if (!ephemeralStore) notFound();
    // no shared database (a preview on Vercel): the server function that took the order may be another one
    const [locale, settings] = await Promise.all([appLocale(q.lang), db.settings()]);
    return (
      <I18nProvider locale={locale} d={getDict(locale)}>
        <TrackLater token={token} phone={settings.contact.phone} />
      </I18nProvider>
    );
  }
  const paid = one(q.paid);
  // back from the payment page: verify with the provider before saying anything
  if (paid === "1") order = await confirmOnlinePayment(order);
  const tipped = await tipReturn(order.id, one(q.tip), one(q.session_id), one(q.tipCancelled));
  const locale = await appLocale(q.lang, order.locale);
  const [view, afterwards] = await Promise.all([trackView(order), afterView(order)]);
  return (
    <I18nProvider locale={locale} d={getDict(locale)}>
      <Tracker token={token} initial={{ ...view, ...(afterwards ? { after: afterwards } : {}) }} paid={paid === "1" || paid === "0" ? paid : undefined} tipped={tipped} />
    </I18nProvider>
  );
}

/** Back from the payment page of a tip for the driver: ask the provider, never the address bar. */
async function tipReturn(orderId: string, paidId?: string, sessionId?: string, cancelledId?: string): Promise<"ok" | "pending" | "failed" | undefined> {
  const id = paidId ?? cancelledId;
  const tip = id ? await db.get("tips", id) : undefined;
  if (!tip || tip.orderId !== orderId) return undefined;
  if (tip.payment.status === "paid") return "ok";
  if (paidId) {
    const state = sessionId ? await confirmCheckout(tip.id, sessionId) : "unknown";
    return state === "paid" ? "ok" : state === "pending" ? "pending" : "failed";
  }
  await failTip(tip.id);
  return "failed";
}
