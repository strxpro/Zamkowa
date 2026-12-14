import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewFlow } from "@/components/reviews/flow";
import { fill, plural, score } from "@/components/reviews/format";
import { GoogleButton } from "@/components/reviews/google-button";
import { ReviewWall } from "@/components/reviews/wall";
import { Mark } from "@/components/ui/mark";
import { Icon } from "@/components/ui/icon";
import { Stars } from "@/components/ui/stars";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { isLocale } from "@/lib/i18n";
import { publishedReviews, reviewStats, toPublic } from "@/lib/reviews";
import type { Review } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const d = getDict(locale, (await db.settings()).texts);
  return { title: d.reviews.meta.title, description: d.reviews.meta.description };
}

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ z?: string; s?: string; o?: string; t?: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const query = await searchParams;
  const [settings, published] = await Promise.all([db.settings(), publishedReviews()]);
  const d = getDict(locale, settings.texts);
  const r = d.reviews;

  // ?t=<tracking token> (the e-mail and the dock's "Oceń zamówienie"): the review is tied to that order,
  // and only an order that has reached the guest; the bare code (?z=) only names it in the lead
  const token = typeof query.t === "string" && /^[A-Za-z0-9_-]{12,80}$/.test(query.t) ? query.t : "";
  const order = token ? await db.find("orders", (o) => o.token === token && (o.status === "delivered" || o.status === "picked_up")) : undefined;
  const orderCode = order ? order.code : typeof query.z === "string" ? query.z.replace(/[^A-Za-z0-9-]/g, "").slice(0, 12) : "";
  const source: Review["source"] = orderCode ? "order" : query.s === "tip" ? "tip" : query.s === "qr" ? "qr" : "site";
  // the stars of the "Czy smakowało?" e-mail: ?o=1…5 opens the form with that many already picked
  const picked = Number(query.o);
  const preset = Number.isInteger(picked) && picked >= 1 && picked <= 5 ? picked : 0;
  const stats = reviewStats(published);
  const { googleReviewUrl, googleRating, googleCount } = settings.contact;

  return (
    <>
      <section id="ocen" data-theme="plum" className="section page-top overflow-hidden">
        <div className="wrap grid gap-y-8 lg:grid-cols-[1.05fr_1fr] lg:items-end lg:gap-x-16">
          <div>
            <h1 className="display t-hero">{orderCode ? r.titleOrder : r.title}</h1>
            <p className="lead mt-6 max-w-xl text-muted">{orderCode ? fill(r.leadOrder, { code: orderCode }) : r.lead}</p>
          </div>
          <div className="lg:pt-36">
            <ReviewFlow publishMin={settings.reviews.publishMinStars} googleMin={settings.reviews.googleMinStars} googleUrl={googleReviewUrl} source={source} rating={preset} order={order ? token : undefined} />
          </div>
        </div>
      </section>

      <section id="opinie" data-theme="paper" className="section">
        <div className="wrap">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
            <div className="max-w-3xl">
              <h2 className="display t-1">{r.list.title}</h2>
            </div>
            <div className="shrink-0 lg:pb-2 lg:text-right">
              {stats.count > 0 ? (
                <>
                  <div className="flex items-end gap-4 lg:justify-end">
                    <span className="display tnum text-[5.5rem] leading-[0.8] sm:text-[7rem]">{score(stats.average, locale)}</span>
                    <span className="pb-1">
                      <Stars value={stats.average} size={24} className="text-wine" />
                      <span className="mt-1 block font-semibold">{plural(stats.count, r.list.count, locale)}</span>
                    </span>
                  </div>
                  <p className="mt-3 text-muted">{r.list.average}</p>
                </>
              ) : (
                <p className="max-w-xs text-muted lg:ml-auto">{r.list.noStats}</p>
              )}
              <p className="mt-2 flex items-start gap-2 text-sm text-muted lg:justify-end">
                <Icon name="info" size={16} className="mt-0.5 shrink-0" />
                {r.list.approved}
              </p>
            </div>
          </div>

          <div className="mt-10 lg:mt-14">
            {published.length > 0 ? (
              <ReviewWall reviews={published.map(toPublic)} />
            ) : (
              <div className="mx-auto max-w-md text-center">
                <div className="mx-auto w-36">
                  <Mark mood="idle" />
                </div>
                <p className="display t-3 mt-4">{r.list.emptyTitle}</p>
                <p className="mt-2 text-muted">{r.list.emptyText}</p>
                <a href="#ocen" className="btn mt-6">
                  <Icon name="star" size={18} />
                  {r.list.rate}
                </a>
              </div>
            )}
          </div>
        </div>
      </section>

      <section data-theme="saffron" className="section">
        <div className="wrap grid gap-8 lg:grid-cols-[1.2fr_1fr] lg:items-center lg:gap-16">
          <div>
            <h2 className="display t-2">{r.google.blockTitle}</h2>
            <p className="lead mt-5 max-w-xl">{r.google.blockText}</p>
          </div>
          <div className="lg:justify-self-end">
            <GoogleButton url={googleReviewUrl} rating={googleRating} count={googleCount} className="w-full sm:w-auto" />
            {googleRating ? <p className="mt-4 max-w-sm text-sm text-muted">{r.google.manual}</p> : null}
          </div>
        </div>
      </section>
    </>
  );
}
