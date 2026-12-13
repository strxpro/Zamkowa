"use client";
/** Ustawienia → Dostawa i odbiór: switches, times, free delivery and the delivery zones (rings around the restaurant). */
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import type { Settings } from "@/lib/types";
import { money } from "@/lib/util";
import { GroupLabel, MoneyInput, parseDecimal, parseZl, zlText } from "../form-kit";
import { saveDelivery, type DeliveryInput } from "./actions";
import { SaveBar, Section, SwitchRow, useDraft, useSave } from "./kit";

type Props = { settings: Settings; open: boolean; onToggle: () => void };
type ZoneDraft = { id: string; name: string; radius: string; fee: string; minOrder: string; eta: string };

const km = (n: number) => String(n).replace(".", ",");
const wholeMinutes = (text: string) => (/^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : null);

function NumField({ label, value, onChange, suffix, invalid, hint, placeholder }: { label: string; value: string; onChange: (v: string) => void; suffix: string; invalid?: boolean; hint?: ReactNode; placeholder?: string }) {
  return (
    <label className="field min-w-0">
      <span className="truncate">{label}</span>
      <MoneyInput value={value} onChange={onChange} suffix={suffix} invalid={invalid} placeholder={placeholder} />
      {hint && <small className="text-sm text-muted">{hint}</small>}
    </label>
  );
}

/** Rings around the restaurant, drawn to scale. One hue: the closer to the kitchen, the deeper the tone. */
function Rings({ zones }: { zones: { n: number; radiusKm: number }[] }) {
  const max = Math.max(...zones.map((z) => z.radiusKm), 0.1);
  const R = 92;
  const sorted = [...zones].sort((a, b) => b.radiusKm - a.radiusKm);
  return (
    <svg viewBox="0 0 220 220" role="img" aria-label={`Strefy dowozu: ${zones.length}, najdalej ${km(max)} km od restauracji`} className="mx-auto block w-full max-w-[15rem]">
      {sorted.map((z) => (
        <circle key={z.n} cx={110} cy={110} r={(z.radiusKm / max) * R} fill="var(--accent)" fillOpacity={0.09} stroke="var(--accent)" strokeOpacity={0.45} strokeWidth={1.5} />
      ))}
      <circle cx={110} cy={110} r={4.5} fill="var(--fg)" stroke="var(--card)" strokeWidth={2} />
      {sorted.map((z, i) => {
        // spread the number tags around the circle so neighbouring rings never cover each other
        const angle = (-70 + i * (360 / Math.max(sorted.length, 5))) * (Math.PI / 180);
        const r = (z.radiusKm / max) * R;
        const x = 110 + Math.cos(angle) * r;
        const y = 110 + Math.sin(angle) * r;
        return (
          <g key={z.n}>
            <circle cx={x} cy={y} r={9.5} fill="var(--card)" stroke="var(--line)" strokeWidth={1.5} />
            <text x={x} y={y + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--fg)">
              {z.n}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function DeliverySection({ settings, open, onToggle }: Props) {
  const d = settings.delivery;
  const { draft, set, dirty, reset, commit } = useDraft({
    enabled: d.enabled,
    lastOrderTime: d.lastOrderTime,
    prepMin: String(d.prepMin),
    pickupEnabled: settings.pickup.enabled,
    pickupPrepMin: String(settings.pickup.prepMin),
    freeFrom: zlText(d.freeFrom),
    halves: d.halves !== false,
    zones: d.zones.map((z): ZoneDraft => ({ id: z.id, name: z.name, radius: km(z.radiusKm), fee: zlText(z.fee), minOrder: zlText(z.minOrder), eta: String(z.etaMin) })),
  });
  const { busy, run } = useSave();
  const toast = useToast();

  const setZone = (index: number, patch: Partial<ZoneDraft>) => set({ zones: draft.zones.map((z, i) => (i === index ? { ...z, ...patch } : z)) });
  const parsed = draft.zones.map((z) => ({ id: z.id, name: z.name.trim(), radiusKm: parseDecimal(z.radius), fee: parseZl(z.fee), minOrder: parseZl(z.minOrder), etaMin: wholeMinutes(z.eta) }));
  // numbers on the map follow the distance, whatever the order of the cards
  const rank = new Map(
    parsed
      .map((z, i) => ({ i, r: z.radiusKm ?? Number.POSITIVE_INFINITY }))
      .sort((a, b) => a.r - b.r)
      .map((z, n) => [z.i, n + 1]),
  );
  const drawable = parsed.flatMap((z, i) => (z.radiusKm && z.radiusKm > 0 ? [{ n: rank.get(i) ?? i + 1, radiusKm: z.radiusKm }] : []));

  const prep = wholeMinutes(draft.prepMin);
  const pickupPrep = wholeMinutes(draft.pickupPrepMin);
  const freeFrom = draft.freeFrom.trim() === "" ? 0 : parseZl(draft.freeFrom);

  const addZone = () => {
    const far = Math.max(0, ...parsed.map((z) => z.radiusKm ?? 0));
    const last = draft.zones[draft.zones.length - 1];
    set({ zones: [...draft.zones, { id: "", name: `do ${km(Math.round((far + 1) * 10) / 10)} km`, radius: km(Math.round((far + 1) * 10) / 10), fee: last?.fee ?? "5", minOrder: last?.minOrder ?? "30", eta: last ? String((wholeMinutes(last.eta) ?? 20) + 5) : "15" }] });
  };

  const save = () => {
    if (prep === null || pickupPrep === null) return toast("Czas przygotowania wpisz w pełnych minutach, np. 30.", { tone: "bad" });
    if (freeFrom === null) return toast("Sprawdź kwotę darmowej dostawy.", { tone: "bad" });
    const zones: DeliveryInput["zones"] = [];
    for (const z of parsed) {
      if (!z.name) return toast("Każda strefa potrzebuje nazwy, np. „Skoczów”.", { tone: "bad" });
      if (z.radiusKm === null || z.fee === null || z.minOrder === null || z.etaMin === null) return toast(`Sprawdź liczby w strefie „${z.name}”.`, { tone: "bad" });
      zones.push({ id: z.id || undefined, name: z.name, radiusKm: z.radiusKm, fee: z.fee, minOrder: z.minOrder, etaMin: z.etaMin });
    }
    void run(() => saveDelivery({ enabled: draft.enabled, lastOrderTime: draft.lastOrderTime, prepMin: prep, pickupEnabled: draft.pickupEnabled, pickupPrepMin: pickupPrep, freeFrom, halves: draft.halves, zones }), commit);
  };

  const far = Math.max(0, ...d.zones.map((z) => z.radiusKm));
  const summary = [d.enabled ? `Dowóz do ${km(far)} km, zamówienia do ${d.lastOrderTime}` : "Dowóz wyłączony", settings.pickup.enabled ? "odbiór osobisty" : "bez odbioru osobistego"].join(" · ");

  return (
    <Section id="dostawa" icon="scooter" title="Dostawa i odbiór" summary={summary} open={open} onToggle={onToggle} dirty={dirty}>
      <div className="grid gap-3 lg:grid-cols-2">
        <SwitchRow title="Dowozimy zamówienia" text="Wyłącz, jeśli na stałe nie dowozisz. Krótką przerwę ustawisz jednym dotknięciem na Pulpicie." checked={draft.enabled} onChange={(enabled) => set({ enabled })} />
        <SwitchRow title="Odbiór osobisty" text="Gość zamawia na stronie i sam przychodzi po jedzenie." checked={draft.pickupEnabled} onChange={(pickupEnabled) => set({ pickupEnabled })} />
        <SwitchRow title="Pizza pół na pół" text="Gość składa pizzę z dwóch połówek w tym samym rozmiarze i płaci za droższą." checked={draft.halves} onChange={(halves) => set({ halves })} />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <label className="field min-w-0">
          <span className="truncate">Zamówienia do godz.</span>
          <input type="time" required value={draft.lastOrderTime} onChange={(e) => e.target.value && set({ lastOrderTime: e.target.value })} className="input tnum max-sm:!pr-2 max-sm:[&::-webkit-calendar-picker-indicator]:hidden" />
        </label>
        <NumField label="Darmowa dostawa od" value={draft.freeFrom} onChange={(v) => set({ freeFrom: v })} suffix="zł" invalid={freeFrom === null} />
        <NumField label="Dowóz: gotowe po" value={draft.prepMin} onChange={(v) => set({ prepMin: v })} suffix="min" invalid={prep === null} />
        <NumField label="Odbiór: gotowe po" value={draft.pickupPrepMin} onChange={(v) => set({ pickupPrepMin: v })} suffix="min" invalid={pickupPrep === null} />
      </div>
      <p className="mt-2 text-sm text-muted">
        {freeFrom ? `Zamówienia od ${money(freeFrom)} dowozimy za darmo.` : "Darmowa dostawa: 0 = nigdy."} Godzinę ostatniego zamówienia goście widzą na stronie. Czas, który obiecujemy gościowi, to przygotowanie + dojazd do jego strefy.
      </p>

      <GroupLabel className="mb-1 mt-8">Strefy dowozu</GroupLabel>
      <p className="mb-4 text-sm text-muted">Liczy się odległość w linii prostej od restauracji. Adres trafia do najbliższej strefy, w której się mieści.</p>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_15rem] md:items-start">
        <ul className="flex flex-col gap-3">
          {draft.zones.map((z, i) => (
            <li key={i} className="rounded-2xl bg-fg/4 p-3">
              <div className="flex items-center gap-2">
                <span className="tnum grid size-8 shrink-0 place-items-center rounded-full bg-card text-sm font-bold shadow-[inset_0_0_0_1.5px_var(--line)]">{rank.get(i)}</span>
                <input aria-label="Nazwa strefy" value={z.name} maxLength={40} onChange={(e) => setZone(i, { name: e.target.value })} placeholder="Nazwa, np. Skoczów" className="input min-w-0 flex-1" />
                <button type="button" aria-label={`Usuń strefę ${z.name}`} onClick={() => set({ zones: draft.zones.filter((_, j) => j !== i) })} className="grid size-11 shrink-0 place-items-center rounded-full text-muted transition hover:bg-bad/10 hover:text-bad active:scale-90">
                  <Icon name="trash" size={20} />
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
                <NumField label="Promień" value={z.radius} onChange={(v) => setZone(i, { radius: v })} suffix="km" invalid={parsed[i].radiusKm === null} />
                <NumField label="Dowóz" value={z.fee} onChange={(v) => setZone(i, { fee: v })} suffix="zł" invalid={parsed[i].fee === null} />
                <NumField label="Zamówienie od" value={z.minOrder} onChange={(v) => setZone(i, { minOrder: v })} suffix="zł" invalid={parsed[i].minOrder === null} />
                <NumField label="Dojazd" value={z.eta} onChange={(v) => setZone(i, { eta: v })} suffix="min" invalid={parsed[i].etaMin === null} />
              </div>
            </li>
          ))}
          <li>
            <button type="button" className="btn btn-soft btn-sm" onClick={addZone} disabled={draft.zones.length >= 12}>
              <Icon name="plus" size={16} /> Dodaj strefę
            </button>
          </li>
        </ul>
        {drawable.length > 0 && (
          <figure className="order-first rounded-2xl bg-fg/4 p-4 md:sticky md:top-4 md:order-none">
            <Rings zones={drawable} />
            <figcaption className="mt-2 text-center text-sm text-muted">Strefy w skali. Kropka w środku to restauracja, numery pasują do listy.</figcaption>
          </figure>
        )}
      </div>

      <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} label="Zapisz dostawę" />
    </Section>
  );
}
