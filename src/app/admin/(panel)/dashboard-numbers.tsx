"use client";
import Link from "next/link";
import { useState, type PointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { longDate, money } from "@/lib/util";
import { plural, weekdayShort } from "./dashboard-format";
import type { DashboardData } from "./dashboard-types";
import { Badge, Card, SectionTitle } from "./ui";

/** "o 2 więcej niż tydzień temu" as a small badge: an arrow and words, never colour alone. */
function Delta({ now, before, format, weekday }: { now: number; before: number; format: (n: number) => string; weekday: string }) {
  const ref = `tydzień temu (${weekday})`;
  if (now === before) return <Badge>tyle samo co {ref}</Badge>;
  const up = now > before;
  return (
    <Badge tone={up ? "ok" : "warn"}>
      <Icon name="arrow" size={13} strokeWidth={2.4} className={up ? "-rotate-90" : "rotate-90"} />
      {format(Math.abs(now - before))} {up ? "więcej" : "mniej"} niż {ref}
    </Badge>
  );
}

/**
 * Fourteen days as one thin line (no chart library): earlier days in the quiet colour, today as
 * the accent dot. Sliding a finger or the mouse over it reads out single days.
 */
function Sparkline({ days, label, format }: { days: { date: string; value: number }[]; label: string; format: (n: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  const W = 280;
  const H = 56;
  const pad = 6;
  const max = Math.max(1, ...days.map((d) => d.value));
  const x = (i: number) => pad + (i * (W - pad * 2)) / Math.max(1, days.length - 1);
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  const path = days.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d.value).toFixed(1)}`).join(" ");
  const last = days.length - 1;
  const shown = at ?? last;
  const point = days[shown];
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - box.left) / box.width;
    setAt(Math.min(last, Math.max(0, Math.round(ratio * last))));
  };
  const total = days.reduce((s, d) => s + d.value, 0);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-muted">{label}</span>
        <span className="tnum font-semibold">
          {at === null || at === last ? "dziś" : longDate(point.date, "pl", { weekday: "short", day: "numeric", month: "short" })}: {format(point.value)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="mt-1 h-14 w-full touch-pan-y"
        role="img"
        aria-label={`${label}: razem ${format(total)}, dziś ${format(days[last]?.value ?? 0)}`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setAt(null)}
      >
        <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {total > 0 && <path d={path} fill="none" stroke="var(--muted)" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
        {at !== null && at !== last && <line x1={x(at)} x2={x(at)} y1={pad / 2} y2={H - pad} stroke="var(--fg)" strokeOpacity="0.25" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      {/* dots sit in HTML so they stay round while the line stretches to the card's width */}
      <div className="pointer-events-none relative -mt-14 h-14">
        {[...new Set([shown, last])].map((i) => (
          <span
            key={i}
            className={`absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card ${i === last ? "bg-accent" : "bg-fg"}`}
            style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(days[i]?.value ?? 0) / H) * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
}

function Mini({ href, label, value, hint }: { href?: string; label: string; value: ReactNode; hint: string }) {
  const inner = (
    <>
      <span className="block truncate text-xs font-semibold text-muted">{label}</span>
      <span className="display tnum mt-1 block text-2xl leading-none">{value}</span>
      <span className="mt-1 block truncate text-xs text-muted">{hint}</span>
    </>
  );
  return href ? (
    <Link href={href} className="block min-w-0 rounded-2xl bg-fg/5 p-3 transition active:scale-[0.98]">
      {inner}
    </Link>
  ) : (
    <div className="min-w-0 rounded-2xl bg-fg/5 p-3">{inner}</div>
  );
}

/** Today's numbers against the same weekday a week ago. Plain figures first, the trend line second. */
export function NumbersCard({ data, counts, today }: { data: DashboardData["numbers"]; counts: DashboardData["counts"]; today: string }) {
  const weekday = weekdayShort(today);
  return (
    <Card>
      <SectionTitle>Dzisiaj w liczbach</SectionTitle>
      <div className="grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted">Zamówienia</p>
          <p className="display tnum mt-1 text-5xl leading-none">{data.orders}</p>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted">Utarg z zamówień</p>
          <p className="display tnum mt-1 text-5xl leading-none">{money(data.revenue)}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Delta now={data.orders} before={data.ordersLastWeek} weekday={weekday} format={(n) => `${n} ${plural(n, "zamówienie", "zamówienia", "zamówień")}`} />
        <Delta now={data.revenue} before={data.revenueLastWeek} weekday={weekday} format={money} />
      </div>

      <div className="mt-5">
        <Sparkline label="Utarg z ostatnich 14 dni" format={money} days={data.days.map((d) => ({ date: d.date, value: d.revenue }))} />
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        <Mini href="/admin/reservations" label="Rezerwacje" value={counts.reservationsToday} hint={counts.reservationsToday ? `${counts.guestsToday} ${plural(counts.guestsToday, "gość", "gości", "gości")}` : "brak na dziś"} />
        <Mini href="/admin/tips" label="Napiwki" value={money(data.tips)} hint={data.tipsCount ? `${data.tipsCount} ${plural(data.tipsCount, "wpłata", "wpłaty", "wpłat")}` : "jeszcze nic"} />
        <Mini label="Wejścia na stronę" value={data.views} hint={data.views ? `${data.visitors} ${plural(data.visitors, "osoba", "osoby", "osób")}` : "strona czeka"} />
      </div>
    </Card>
  );
}
