"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { useLive } from "@/lib/use-live";
import { longDate } from "@/lib/util";
import { DailyCard } from "./dashboard-daily";
import { ago, dayName, greeting, plural } from "./dashboard-format";
import { NumbersCard } from "./dashboard-numbers";
import { QuickSwitches } from "./dashboard-switches";
import type { DashboardData, DishLite, TimelineEntry, TimelineKind } from "./dashboard-types";
import { Badge, Card, Empty, Page, SectionTitle, Stat } from "./ui";

const DEMO_KEY = "zk_demo_note_hidden";

/** The owner's morning screen: one column on the phone, two on a desktop, refreshed every 15 s. */
export function Dashboard({ initial, dishes, categories }: { initial: DashboardData; dishes: DishLite[]; categories: { id: string; name: string }[] }) {
  const live = useLive<DashboardData>("/api/admin/dashboard", 15000, initial);
  const data = live.data ?? initial;
  const { counts, open } = data;

  return (
    <Page title={greeting(data.hour)} subtitle={<OpenLine today={data.today} open={open} />}>
      {(initial.hasDemo || data.hasDemo) && <DemoNote />}

      <section aria-label="Teraz" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Nowe zamówienia" value={counts.newOrders} icon="bag" href="/admin/orders" theme={counts.newOrders ? "wine" : undefined} hint={counts.newOrders ? `${plural(counts.newOrders, "czeka", "czekają", "czeka")} na przyjęcie` : "nic nie czeka"} />
        <Stat label="W realizacji" value={counts.activeOrders} icon="fire" href="/admin/orders" hint={counts.activeOrders ? "kuchnia i dostawa" : "spokojnie"} />
        <Stat
          label="Rezerwacje dziś"
          value={counts.reservationsToday}
          icon="calendar"
          href="/admin/reservations"
          theme={counts.reservationsPending ? "saffron" : undefined}
          hint={counts.reservationsPending ? `${counts.reservationsPending} ${plural(counts.reservationsPending, "czeka", "czekają", "czeka")} na potwierdzenie` : counts.reservationsToday ? `${counts.guestsToday} ${plural(counts.guestsToday, "gość", "gości", "gości")}` : "brak na dziś"}
        />
        <Stat label="Opinie do decyzji" value={counts.reviewsPending} icon="star" href="/admin/reviews" theme={counts.reviewsPending ? "saffron" : undefined} hint={counts.reviewsPending ? "pokazać na stronie?" : "wszystko załatwione"} />
        <div className="col-span-2 lg:col-span-1">
          <Stat label="Nieprzeczytana poczta" value={counts.mailsUnread} icon="mail" href="/admin/mail" theme={counts.mailsUnread ? "cream" : undefined} hint={counts.mailsUnread ? "do przeczytania" : "skrzynka czysta"} />
        </div>
      </section>

      {/* phone: one column in the order of the day; desktop: figures left, controls right */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <div className="contents lg:flex lg:flex-col lg:gap-5">
          <div className="order-3 lg:order-none">
            <NumbersCard data={data.numbers} counts={counts} today={data.today} />
          </div>
          <div className="order-4 lg:order-none">
            <Timeline entries={data.timeline} now={data.now} />
          </div>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-5">
          <div className="order-1 lg:order-none">
            <QuickSwitches data={data.switches} keyed={data.aiKeyed} refresh={live.refresh} />
          </div>
          <div className="order-2 lg:order-none">
            <DailyCard data={data.daily} today={data.today} dishes={dishes} categories={categories} refresh={live.refresh} />
          </div>
          <div className="order-5 lg:order-none">
            <Shortcuts screenToken={data.screenToken} />
          </div>
        </div>
      </div>
    </Page>
  );
}

function OpenLine({ today, open }: { today: string; open: DashboardData["open"] }) {
  const next = open.nextOpen ? `otwieramy ${dayName(today, open.nextOpen.date)} o ${open.nextOpen.time}` : null;
  return (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <span className="first-letter:uppercase">{longDate(today)}</span>
      {open.open ? (
        <Badge tone="ok" dot>
          Otwarte do {open.until}
          {open.closesInMin !== undefined && open.closesInMin <= 45 ? ` · jeszcze ${open.closesInMin} min` : ""}
        </Badge>
      ) : (
        <Badge tone="muted">Zamknięte{next ? ` · ${next}` : ""}</Badge>
      )}
      <span className="tnum text-sm">
        {open.hours ? `Dziś ${open.hours}` : "Dziś nieczynne"}
        {open.note ? ` · ${open.note}` : ""}
      </span>
    </span>
  );
}

/** Shown while the database still holds the sample rows of the demo; hidden per browser once dismissed. */
function DemoNote() {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(DEMO_KEY) === "1");
    } catch {
      setHidden(false);
    }
  }, []);
  if (hidden) return null;
  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DEMO_KEY, "1");
    } catch {}
  };
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-saffron/25 px-4 py-3 text-sm">
      <Icon name="info" size={20} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p>
          <b>To są dane przykładowe.</b> Zamówienia, rezerwacje, opinie, napiwki i wiadomości z dopiskiem „demo” pokazują, jak działa panel. Usuniesz je jednym przyciskiem.
        </p>
        <Link href="/admin/settings#demo" className="btn btn-ink btn-sm mt-2.5">
          Zobacz, jak je usunąć
        </Link>
      </div>
      <button type="button" onClick={dismiss} aria-label="Schowaj tę informację" className="-mr-1.5 -mt-1 grid size-11 shrink-0 place-items-center rounded-full transition hover:bg-fg/10">
        <Icon name="x" size={18} />
      </button>
    </div>
  );
}

const kinds: Record<TimelineKind, { icon: IconName; tint: string }> = {
  order: { icon: "bag", tint: "bg-wine/12 text-wine" },
  reservation: { icon: "calendar", tint: "bg-plum/12 text-plum" },
  review: { icon: "star", tint: "bg-saffron/30 text-fg" },
  tip: { icon: "wallet", tint: "bg-ok/15 text-forest" },
  mail: { icon: "mail", tint: "bg-fg/8 text-fg" },
};

function Timeline({ entries, now }: { entries: TimelineEntry[]; now: string }) {
  return (
    <Card>
      <SectionTitle>Co się dzieje</SectionTitle>
      {entries.length === 0 ? (
        <Empty icon="sparkle" title="Na razie cisza" text="Nowe zamówienia, rezerwacje, opinie, napiwki i wiadomości pojawią się tutaj same." />
      ) : (
        <ul>
          {entries.map((e) => (
            <li key={e.id} className="border-b border-line last:border-0">
              <Link href={e.href} className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-fg/4 active:bg-fg/6">
                <span className={`grid size-10 shrink-0 place-items-center rounded-full ${kinds[e.kind].tint}`}>
                  <Icon name={kinds[e.kind].icon} size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-semibold">{e.title}</span>
                    <span className="tnum shrink-0 text-xs text-muted">{ago(now, e.at)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm text-muted">{e.text}</span>
                    {e.demo && <Badge>demo</Badge>}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Shortcuts({ screenToken }: { screenToken: string }) {
  const tile = "flex min-h-24 flex-col items-center justify-center gap-2 rounded-3xl bg-card px-2 py-4 text-center text-sm font-semibold leading-tight shadow-[0_1px_0_var(--line)] transition active:scale-95";
  return (
    <nav aria-label="Skróty" className="grid grid-cols-3 gap-2.5">
      <a href="/pl" target="_blank" rel="noreferrer" className={tile}>
        <Icon name="external" size={24} />
        Zobacz stronę
      </a>
      <a href={`/screen/${encodeURIComponent(screenToken)}`} target="_blank" rel="noreferrer" className={tile}>
        <Icon name="monitor" size={24} />
        Ekran dla obsługi
      </a>
      <Link href="/admin/connect" className={tile}>
        <Icon name="telegram" size={24} />
        Asystent Telegram
      </Link>
    </nav>
  );
}
