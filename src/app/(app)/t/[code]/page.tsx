import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { I18nProvider } from "@/components/i18n";
import { appLocale } from "@/lib/app-locale";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { t } from "@/lib/i18n";
import { TIP_MAX, TIP_MIN, cardByCode, confirmCheckout, failTip, recipientPercents, stripeEnabled } from "@/lib/tips";
import { TipScreen, type TipView } from "./tip";

type Query = { lang?: string; paid?: string; session_id?: string; cancelled?: string };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }): Promise<Metadata> {
  const locale = await appLocale((await searchParams).lang);
  return { title: getDict(locale).tips.meta.title };
}

/**
 * The page behind a tip card's QR code / NFC tag. No site chrome: it should feel like a tiny app.
 * It also is the page Stripe sends the guest back to (`?paid=<tipId>&session_id=…` or `?cancelled=<tipId>`):
 * the session is checked with Stripe here, on the server, before anything is shown as paid.
 */
export default async function TipPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Query> }) {
  const [{ code }, query] = await Promise.all([params, searchParams]);
  let wanted = code;
  try {
    wanted = decodeURIComponent(code);
  } catch {}
  const card = await cardByCode(wanted);
  if (!card || !card.active) notFound();
  const [settings, staff] = await Promise.all([db.settings(), db.list("staff")]);
  const people = recipientPercents(card, staff);
  if (!people.length) notFound();

  const locale = await appLocale(query.lang);
  const d = getDict(locale, settings.texts);

  let paid: TipView["paid"];
  let notice: TipView["notice"];
  const paidId = one(query.paid);
  const cancelledId = one(query.cancelled);
  if (paidId) {
    const sessionId = one(query.session_id);
    const state = sessionId ? await confirmCheckout(paidId, sessionId) : "unknown";
    const tip = await db.get("tips", paidId);
    if (tip && tip.cardId === card.id && tip.payment.status === "paid") paid = { amount: tip.amount, demo: tip.payment.method === "demo" };
    else notice = state === "pending" ? "pending" : "failed";
  } else if (cancelledId) {
    const tip = await db.get("tips", cancelledId);
    if (tip && tip.cardId === card.id && tip.payment.status !== "paid") {
      await failTip(tip.id);
      notice = "failed";
    }
  }

  const presets = [...new Set(settings.tips.presets.filter((p) => Number.isInteger(p) && p >= TIP_MIN && p <= TIP_MAX))].sort((a, b) => a - b).slice(0, 8);
  const view: TipView = {
    code: card.code,
    design: card.design,
    mode: card.mode,
    people: people.map((p) => ({ id: p.staff.id, name: p.staff.name, role: t(p.staff.role, locale), avatar: p.staff.avatar, accent: p.staff.accent, percent: p.percent })),
    presets,
    min: TIP_MIN,
    max: TIP_MAX,
    demo: !stripeEnabled(),
    thanks: t(settings.tips.thanks, locale),
    paid,
    notice,
  };

  return (
    <I18nProvider locale={locale} d={d}>
      <TipScreen view={view} />
    </I18nProvider>
  );
}
