import type { Metadata } from "next";
import { db } from "@/lib/db";
import { abs } from "@/lib/site";
import { cardTotals, openBalances, recipientPercents, stripeEnabled } from "@/lib/tips";
import { money } from "@/lib/util";
import { Callout, Page } from "../ui";
import { AutoRefresh } from "../ui-client";
import { TipsDesk, type DeskTab } from "./desk";
import type { CardView, PayoutView, PersonView, TipView } from "./view";

export const metadata: Metadata = { title: "Napiwki" };

const TABS: DeskTab[] = ["payouts", "team", "cards"];

/** "132,74" + small "zł": big numbers that still fit a phone tile */
function Zl({ value, big = false }: { value: number; big?: boolean }) {
  return (
    <span className={`display tnum block leading-none ${big ? "text-5xl sm:text-6xl" : "text-3xl sm:text-4xl"}`}>
      {money(value).replace(/\s*zł$/, "")}
      <span className={`ml-1.5 ${big ? "text-2xl" : "text-lg"}`}>zł</span>
    </span>
  );
}

export default async function TipsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const query = await searchParams;
  const [staff, cards, tips, payouts, drivers] = await Promise.all([db.list("staff"), db.list("tipCards"), db.list("tips"), db.list("payouts"), db.list("drivers")]);
  const live = stripeEnabled();

  const balances = openBalances(tips, payouts);
  const totals = cardTotals(tips);
  const settled = new Set(payouts.flatMap((p) => p.tipIds.map((t) => `${p.staffId}:${t}`)));
  // a tip from the tracking page is the driver's: their id stands in its share
  const nameOf = new Map([...drivers.map((x) => [x.id, x.name] as const), ...staff.map((x) => [x.id, x.name] as const)]);
  const cardOf = new Map(cards.map((c) => [c.id, c.label]));
  const orderIds = new Set(tips.flatMap((t) => (t.orderId ? [t.orderId] : [])));
  const codeOf = new Map(orderIds.size ? (await db.list("orders")).filter((o) => orderIds.has(o.id)).map((o) => [o.id, o.code] as const) : []);
  const tipFrom = (t: (typeof tips)[number]) => (t.orderId ? `${t.driverId ? `kierowca ${nameOf.get(t.driverId) ?? ""}`.trim() : "zespół"} · zamówienie ${codeOf.get(t.orderId) ?? "?"}` : (cardOf.get(t.cardId) ?? "usunięta wizytówka"));
  const paid = tips.filter((t) => t.payment.status === "paid").sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const people: PersonView[] = staff.map((s) => {
    const b = balances.get(s.id);
    return {
      id: s.id,
      name: s.name,
      role: { pl: s.role.pl ?? "", en: s.role.en ?? "", it: s.role.it ?? "" },
      ...(s.avatar ? { avatar: s.avatar } : {}),
      accent: s.accent,
      active: s.active,
      payout: s.payout,
      owed: b?.owed ?? 0,
      open: b?.tipIds.length ?? 0,
      demo: b?.demo ?? 0,
      history: tips.some((t) => t.shares.some((x) => x.staffId === s.id)) || payouts.some((p) => p.staffId === s.id),
    };
  });

  const cardViews: CardView[] = cards.map((c) => ({
    id: c.id,
    code: c.code,
    label: c.label,
    mode: c.mode,
    staffIds: c.staffIds,
    weights: c.weights ?? {},
    design: c.design,
    active: c.active,
    scans: c.scans ?? 0,
    collected: totals.get(c.id)?.collected ?? 0,
    count: totals.get(c.id)?.count ?? 0,
    url: abs(`/t/${c.code}`),
    recipients: recipientPercents(c, staff).map((r) => ({ id: r.staff.id, name: r.staff.name, percent: r.percent })),
  }));

  const recent: TipView[] = paid.slice(0, 15).map((t) => ({
    id: t.id,
    amount: t.amount,
    fee: t.fee,
    at: t.createdAt,
    card: tipFrom(t),
    ...(t.rating ? { rating: t.rating } : {}),
    ...(t.message ? { message: t.message } : {}),
    method: t.payment.method,
    demo: Boolean(t.demo),
    shares: t.shares.map((s) => ({ name: nameOf.get(s.staffId) ?? "—", amount: s.amount, paid: settled.has(`${s.staffId}:${t.id}`) })),
  }));

  const history: PayoutView[] = [...payouts]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 40)
    .map((p) => ({ id: p.id, name: nameOf.get(p.staffId) ?? "—", amount: p.amount, method: p.method, ...(p.note ? { note: p.note } : {}), at: p.at, tips: p.tipIds.length }));

  const owed = people.reduce((sum, p) => sum + p.owed, 0);
  const owedDemo = people.reduce((sum, p) => sum + p.demo, 0);
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const month = paid.filter((t) => t.createdAt >= since);
  const monthSum = month.reduce((sum, t) => sum + t.amount, 0);

  return (
    <Page title="Napiwki" subtitle="Wizytówki z kodem QR i NFC, podział między ludzi i rozliczenia.">
      <AutoRefresh every={20000} />

      {!live && (
        <Callout>
          <b>Tryb demo.</b> Bez klucza <code>STRIPE_SECRET_KEY</code> gość widzi płatność „na niby” i nic nie jest pobierane. Takie napiwki mają tu znaczek „demo” — nie wypłacaj ich naprawdę.
        </Callout>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3">
        <div data-theme={owed > 0 ? "wine" : undefined} className={`col-span-2 rounded-[1.75rem] p-4 shadow-[0_1px_0_var(--line)] sm:p-5 lg:col-span-1 ${owed > 0 ? "bg-bg text-fg" : "bg-card text-fg"}`}>
          <p className="text-sm font-semibold text-muted">Do wypłaty</p>
          <div className="mt-2">
            <Zl value={owed} big />
          </div>
          <p className="mt-2 text-sm text-muted">{owed === 0 ? "Wszyscy rozliczeni." : owedDemo > 0 ? `w tym ${money(owedDemo)} z trybu demo` : `dla ${people.filter((p) => p.owed > 0).length} os.`}</p>
        </div>
        <div className="rounded-[1.75rem] bg-card p-4 shadow-[0_1px_0_var(--line)] sm:p-5">
          <p className="text-sm font-semibold text-muted">Ostatnie 30 dni</p>
          <div className="mt-2">
            <Zl value={monthSum} />
          </div>
          <p className="mt-2 text-sm text-muted">napiwków: {month.length}</p>
        </div>
        <div className="rounded-[1.75rem] bg-card p-4 shadow-[0_1px_0_var(--line)] sm:p-5">
          <p className="text-sm font-semibold text-muted">Średni napiwek</p>
          <div className="mt-2">
            <Zl value={month.length ? Math.round(monthSum / month.length) : 0} />
          </div>
          <p className="mt-2 text-sm text-muted">z ostatnich 30 dni</p>
        </div>
      </div>

      <TipsDesk initial={TABS.find((t) => t === query.tab) ?? "payouts"} people={people} cards={cardViews} recent={recent} history={history} live={live} />
    </Page>
  );
}
