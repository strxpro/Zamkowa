import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { I18nProvider } from "@/components/i18n";
import { appLocale } from "@/lib/app-locale";
import { db } from "@/lib/db";
import { fill, getDict } from "@/lib/dict";
import { confirmOnlinePayment, payState } from "@/lib/orders";
import type { PaymentMethod } from "@/lib/types";
import { PayScreen, type PayView } from "./pay-screen";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string | string[]; r?: string | string[] }> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ token }, q] = await Promise.all([params, searchParams]);
  const order = await db.find("orders", (o) => o.token === token);
  if (!order) return { title: "Zamkowa" };
  const d = getDict(await appLocale(q.lang, order.locale));
  return { title: `${fill(d.order.payPage.title, { code: order.code })} · Zamkowa`, robots: { index: false, follow: false } };
}

/**
 * Where the online payment sends the guest back (Stripe's success and cancel URLs, lib/orders.ts).
 * The token is the only key: a wrong one is a 404. Stripe is asked first, so a paid order goes
 * straight on to its tracking page; anything else gets one screen with its next step:
 *   ?r=ok      the bank is still confirming → "pending", the page keeps asking
 *   ?r=cancel  the guest stepped back → pay again, or pay at the door
 *   (none)     an unpaid order opened from a link → the same choices
 *   too late   the order can no longer be paid → order again
 */
export default async function PayPage({ params, searchParams }: Props) {
  const [{ token }, q] = await Promise.all([params, searchParams]);
  const found = await db.find("orders", (o) => o.token === token);
  if (!found) notFound();
  const order = await confirmOnlinePayment(found);
  const lang = one(q.lang);
  const state = payState(order);
  const keep = lang ? `lang=${encodeURIComponent(lang)}` : "";
  if (state === "paid") redirect(`/track/${token}?paid=1${keep ? `&${keep}` : ""}`);
  if (state === "offline") redirect(`/track/${token}${keep ? `?${keep}` : ""}`);

  const r = one(q.r);
  const view: PayView = state === "expired" ? "expired" : r === "ok" ? "pending" : r === "cancel" ? "cancelled" : "waiting";
  const [settings, locale] = await Promise.all([db.settings(), appLocale(q.lang, order.locale)]);
  const atDoor = settings.delivery.payments.filter((m): m is Exclude<PaymentMethod, "online"> => m !== "online");

  return (
    <I18nProvider locale={locale} d={getDict(locale)}>
      <PayScreen token={token} code={order.code} total={order.total} type={order.type} initial={view} atDoor={atDoor} phone={settings.contact.phone} keep={keep} />
    </I18nProvider>
  );
}
