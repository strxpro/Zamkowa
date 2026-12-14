import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import "../../globals.css";
import { I18nProvider } from "@/components/i18n";
import { CartProvider } from "@/components/order/cart";
import { Chat } from "@/components/chat/chat";
import { CartSheet } from "@/components/order/cart-sheet";
import { CartUiProvider } from "@/components/order/cart-ui";
import { DeliveredNotice } from "@/components/order/delivered-notice";
import { HalfBuilder, HalfBuilderProvider } from "@/components/order/half-builder";
import { OptionsProvider } from "@/components/order/options";
import { MascotProvider } from "@/components/mascot/mascot";
import { halvesOn } from "@/components/order/pricing";
import { AnalyticsBeacon } from "@/components/site/analytics-beacon";
import { Dock } from "@/components/site/dock";
import { Footer } from "@/components/site/footer";
import { Header, type Social, type OpenInfo } from "@/components/site/header";
import { Notice } from "@/components/site/notice";
import { Preloader } from "@/components/site/preloader";
import { LiveRefresh, SmoothScroll } from "@/components/site/smooth";
import { ToastProvider } from "@/components/ui/toast";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { fontVars } from "@/lib/fonts";
import { openState, week } from "@/lib/hours";
import { isLocale, locales, localeTags, t, type Locale } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site";
import { addDays, local } from "@/lib/util";

// what a guest sees depends on the clock (open / closed, today's pick) and on the live database
export const dynamic = "force-dynamic";

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1a1314" };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const s = await db.settings();
  const title = `${s.name} — ${s.contact.city}`;
  const description = t(s.tagline, locale);
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: title, template: `%s · ${s.name} ${s.contact.city}` },
    description,
    alternates: { canonical: `/${locale}`, languages: Object.fromEntries(locales.map((l) => [l, `/${l}`])) },
    openGraph: { type: "website", siteName: s.name, title, description, locale: localeTags[locale].replace("-", "_"), images: [{ url: "/opengraph-image.jpg", width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description, images: ["/opengraph-image.jpg"] },
    formatDetection: { telephone: true, address: true },
  };
}

const schemaDay = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function SiteLayout({ children, params }: Props) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale: Locale = raw;
  const [settings, categories, menu] = await Promise.all([db.settings(), db.list("categories"), db.list("items")]);
  const d = getDict(locale, settings.texts);
  // what the options sheet needs on every page: toppings, things offered beside a dish, dishes with a choice
  const hidden = new Set(categories.filter((x) => x.hidden).map((x) => x.id));
  const optionItems = menu.filter((i) => i.orderable && !hidden.has(i.categoryId) && Boolean(i.choices?.length || i.extraFor?.length || i.sideFor?.length));
  // the first page of a visit opens behind the intro
  const intro = (await headers()).get("x-zk-intro") === "1";

  const state = openState(settings);
  const today = local().date;
  const next = state.nextOpen;
  const info: OpenInfo = {
    open: state.open,
    until: state.until,
    nextTime: next?.time,
    nextDay: !next ? undefined : next.date === today ? d.common.open.today : next.date === addDays(today, 1) ? d.common.open.tomorrow : d.common.days.long[new Date(`${next.date}T12:00:00Z`).getUTCDay()],
  };
  const n = settings.notice;
  const notice = n.active && (!n.until || n.until > new Date().toISOString()) ? t(n.text, locale) : "";

  const c = settings.contact;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: `${settings.name} ${c.city}`,
    url: `${SITE_URL}/${locale}`,
    telephone: c.phone,
    email: c.email,
    servesCuisine: ["Pizza", "Italian", "Burgers"],
    address: { "@type": "PostalAddress", streetAddress: c.street, postalCode: c.postal, addressLocality: c.city, addressCountry: "PL" },
    geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lng },
    hasMenu: `${SITE_URL}/${locale}/menu`,
    acceptsReservations: settings.reservations.enabled ? `${SITE_URL}/${locale}/rezerwacja` : false,
    openingHoursSpecification: week(settings)
      .filter((h) => !h.closed)
      .map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: schemaDay[h.day], opens: h.open, closes: h.close })),
  };

  // only the profiles the owner has filled in (Ustawienia → Kontakt), and only real web addresses
  const socials: Social[] = (
    [
      { href: c.instagram, label: "Instagram", icon: "instagram" },
      { href: c.facebook, label: "Facebook", icon: "facebook" },
    ] as const
  ).flatMap((x) => (x.href && /^https:\/\//.test(x.href) ? [{ href: x.href, label: x.label, icon: x.icon }] : []));
  const mapUrl = `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`;
  return (
    <html lang={locale} className={fontVars} data-intro={intro ? "" : undefined}>
      <body data-theme="paper" className="site min-h-dvh">
        <Preloader />
        <I18nProvider locale={locale} d={d}>
          <ToastProvider>
            <CartProvider>
              {/* the priced basket and its one sheet: the dock, the header and every add button talk to it */}
              <CartUiProvider>
                {/* what a dish asks before it is added (a pizza: size and toppings; a sauce: which one): one sheet for every add button */}
                <OptionsProvider items={optionItems}>
                  {/* half-and-half pizzas: one builder sheet, opened from the menu, the ordering list and a pizza's own sheet */}
                  <HalfBuilderProvider enabled={halvesOn(settings)}>
                    {/* Baszta, the little tower: pops up beside a forgotten field, and holds a sign at the end of every page */}
                    <MascotProvider>
                      <SmoothScroll />
                      <LiveRefresh />
                      <AnalyticsBeacon locale={locale} />
                      <Header info={info} phone={c.phone} address={`${c.street}, ${c.city}`} mapUrl={mapUrl} socials={socials} />
                      <main>{children}</main>
                      <Footer settings={settings} d={d} locale={locale} />
                      <Dock phone={c.phone} />
                      <CartSheet />
                      <Chat phone={c.phone} mapUrl={mapUrl} />
                      <HalfBuilder />
                      {notice && <Notice text={notice} tone={n.tone} />}
                      <DeliveredNotice />
                    </MascotProvider>
                  </HalfBuilderProvider>
                </OptionsProvider>
              </CartUiProvider>
            </CartProvider>
          </ToastProvider>
        </I18nProvider>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      </body>
    </html>
  );
}
