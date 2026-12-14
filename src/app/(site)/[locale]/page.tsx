import Link from "next/link";
import { notFound } from "next/navigation";
import { Daily, type DayPick } from "@/components/home/daily";
import { Hero, type HeroPizza, type HeroRoom } from "@/components/home/hero";
import { Layers } from "@/components/home/layers";
import { MenuBoard } from "@/components/home/board";
import { Gallery } from "@/components/home/gallery";
import { DeliveryTeaser, ReserveTeaser, Story, Ticker } from "@/components/home/sections";
import { halvesOn } from "@/components/order/pricing";
import { GoogleButton } from "@/components/reviews/google-button";
import { ReviewWall } from "@/components/reviews/wall";
import { Mark } from "@/components/ui/mark";
import { Icon } from "@/components/ui/icon";
import { liveFloor } from "@/lib/availability";
import { db } from "@/lib/db";
import { lineEm } from "@/lib/fit";
import { getDict } from "@/lib/dict";
import { fill } from "@/lib/fill";
import { week } from "@/lib/hours";
import { isLocale, t as l10n } from "@/lib/i18n";
import { byOrder, dailyPick, priceOf } from "@/lib/menu";
import { GALLERY } from "@/lib/photos";
import { publishedReviews, reviewStats, toPublic } from "@/lib/reviews";
import { addDays, local, money, prettyPhone, telHref } from "@/lib/util";

const INTERIOR = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `/media/interior/0${n}.webp`);
/** the pizzas of the first screen, in the order they come: each has a big render in public/media/3d/hero/ */
/** the room behind the wall of the first screen, in the order the pictures take turns */
const ROOMS: HeroRoom[] = [
  { src: "/media/room/01.webp", focus: "22% 38%" },
  { src: "/media/room/06.webp", focus: "57% 40%" },
  { src: "/media/room/04.webp", focus: "40% 55%" },
  { src: "/media/room/05.webp", focus: "62% 50%" },
];
const HERO = ["prosciutto", "kapitanska", "verde", "pepperoni", "mozzarella", "vegetarian", "margherita", "capricciosa"];

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [settings, items, categories, reviews, floor] = await Promise.all([db.settings(), db.list("items"), db.list("categories"), publishedReviews(), liveFloor()]);
  const d = getDict(locale, settings.texts);
  const now = local();

  // a different dish for each of the next seven days; only today's can be the owner's own choice
  const days: DayPick[] = [];
  for (let i = 0; i < 7; i++) {
    const item = dailyPick(items, i === 0 ? settings : { daily: { mode: "auto" } }, Date.now() + i * 86400000);
    if (!item) break;
    const date = addDays(now.date, i);
    days.push({ date, item, label: i === 0 ? d.common.open.today : i === 1 ? d.common.open.tomorrow : d.common.days.long[(now.weekday + i) % 7] });
  }

  // the chalkboard draws one of these pizzas; its notes are only what the menu and the settings say
  const drawable = categories.some((c) => c.id === "pizza" && !c.hidden) ? items.filter((i) => i.categoryId === "pizza" && i.available && i.orderable).sort(byOrder) : [];
  const bd = d.home.board;
  const delivery = settings.delivery;
  const freeZone = delivery.enabled ? delivery.zones.find((z) => z.fee === 0) : undefined;
  const boardNotes = [
    drawable.length ? fill(bd.cheapest, { price: money(Math.min(...drawable.map((i) => priceOf(i))), locale) }) : "",
    fill(bd.last, { time: delivery.lastOrderTime }),
    halvesOn(settings) ? bd.halves : "",
    delivery.enabled && delivery.freeFrom > 0 ? fill(bd.freeFrom, { sum: money(delivery.freeFrom, locale) }) : freeZone ? fill(freeZone.minOrder ? bd.zoneFreeMin : bd.zoneFree, { zone: freeZone.name, min: money(freeZone.minOrder, locale) }) : "",
  ].filter(Boolean);

  // the first screen: a pizza made of two halves of these, swapped as the guest watches
  const heroPizzas: HeroPizza[] = HERO.flatMap((slug) => {
    const item = items.find((i) => i.image === `/media/3d/pizza/${slug}.webp` && i.available && i.orderable && i.variants?.length);
    return item ? [{ id: item.id, name: l10n(item.name, locale), price: priceOf(item), src: `/media/3d/hero/${slug}.webp` }] : [];
  });

  const pizzas = items.filter((i) => i.categoryId === "pizza" && i.available).length;
  const stats = reviewStats(reviews);
  const c = settings.contact;
  // the phone number is set as wide as its column: its width in em, with the round icon and the gap before it
  const phoneFit = ((lineEm(prettyPhone(c.phone), 0) + 0.86 + 0.26) * 1.05).toFixed(3);

  return (
    <>
      <Hero pizzas={heroPizzas} rooms={ROOMS} />
      <Ticker lastOrder={settings.delivery.lastOrderTime} />
      {days.length > 0 && <Daily days={days} />}
      <MenuBoard pizzas={drawable} notes={boardNotes} />
      <Layers />
      <Story facts={[String(pizzas), "40", settings.delivery.lastOrderTime]} images={[INTERIOR[0], INTERIOR[3], INTERIOR[5]]} />
      <ReserveTeaser initial={{ tables: floor.tables, state: floor.state, floor: floor.floor }} enabled={settings.reservations.enabled} />
      <DeliveryTeaser zones={settings.delivery.zones} payments={settings.delivery.payments.length} restaurant={{ lat: c.lat, lng: c.lng }} />
      <Gallery shots={[...GALLERY]} />

      <section data-theme="paper" className="section">
        <div className="wrap">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <h2 className="display t-1" data-reveal>
              {d.home.reviews.title}
            </h2>
            {c.googleReviewUrl && <GoogleButton url={c.googleReviewUrl} rating={c.googleRating} count={c.googleCount} className="self-start md:self-auto" />}
          </div>
          <div className="mt-10 md:mt-14">
            {reviews.length > 0 ? (
              <ReviewWall reviews={reviews.map(toPublic)} limit={6} />
            ) : (
              <div className="flex flex-col items-center gap-4 py-10 text-center">
                <Mark mood="wave" className="h-36 w-36" />
                <p className="lead text-muted">{d.home.reviews.empty}</p>
              </div>
            )}
          </div>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link href={`/${locale}/opinie`} className="btn btn-lg">
              <Icon name="star" size={20} />
              {d.home.reviews.write}
            </Link>
            {stats.count > 6 && (
              <Link href={`/${locale}/opinie#wszystkie`} className="btn btn-lg btn-ghost">
                {d.home.reviews.all}
                <Icon name="arrow" size={20} />
              </Link>
            )}
          </div>
        </div>
      </section>

      <section id="kontakt" data-theme="wine" className="section scroll-mt-[var(--header-h)] !pb-32 md:!pb-40">
        <div className="wrap grid gap-12 lg:grid-cols-[1.15fr_1fr] lg:gap-20">
          <div className="fit-box min-w-0">
            <h2 className="display t-1" data-reveal>
              {d.home.contact.title}
            </h2>
            {/* the one big thing here: the number, as wide as the column. Tap it and the phone rings. */}
            <a href={telHref(c.phone)} className="display fit-line mt-9 flex items-center gap-[0.26em] !leading-none !tracking-[0]" style={{ "--fit": phoneFit } as React.CSSProperties} data-reveal>
              <span className="grid size-[0.86em] shrink-0 place-items-center rounded-full bg-accent text-on-accent">
                <Icon name="phone" size={24} className="h-[46%] w-[46%]" />
              </span>
              {prettyPhone(c.phone)}
            </a>
            <address className="mt-10 not-italic" data-reveal>
              <p className="display text-[clamp(1.7rem,5.6vw,2.7rem)] leading-[1.05]">
                {c.street}
                <br />
                {c.postal} {c.city}
              </p>
              <p className="mt-3 text-lg text-muted">
                {d.common.footer.nextTo} · {d.common.footer.parking}
              </p>
            </address>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row" data-reveal>
              <a href={c.mapsUrl} target="_blank" rel="noopener noreferrer" className="btn btn-lg btn-ghost">
                <Icon name="navigation" size={20} />
                {d.common.cta.route}
              </a>
            </div>
            <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-lg" data-reveal>
              {c.phone2 && (
                <a href={telHref(c.phone2)} className="underline decoration-line underline-offset-4 hover:decoration-current">
                  {prettyPhone(c.phone2)}
                </a>
              )}
              <a href={`mailto:${c.email}`} className="underline decoration-line underline-offset-4 hover:decoration-current">
                {c.email}
              </a>
            </p>
          </div>

          <div data-reveal>
            <h3 className="eyebrow text-muted">{d.common.open.hours}</h3>
            <ul className="mt-4">
              {week(settings).map((h) => {
                const today = h.day === now.weekday;
                return (
                  <li key={h.day} className={`flex items-baseline justify-between gap-4 border-b border-line py-3.5 ${today ? "text-accent" : ""}`}>
                    <span className="flex items-center gap-3 text-lg capitalize">
                      {d.common.days.long[h.day]}
                      {today && <span className="chip chip-accent normal-case">{d.home.contact.today}</span>}
                    </span>
                    <span className="display tnum text-[1.7rem] leading-none">{h.closed ? d.common.open.closedDay : `${h.open}–${h.close}`}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-5 text-muted">{d.common.open.lastOrder.replace("{time}", settings.delivery.lastOrderTime)}</p>
          </div>
        </div>
      </section>
    </>
  );
}
