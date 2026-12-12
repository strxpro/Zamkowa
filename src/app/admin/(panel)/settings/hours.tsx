"use client";
/** Ustawienia → Godziny otwarcia: the week + days that differ (holidays, private events). */
import { Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { week, weekGroups } from "@/lib/hours";
import type { Settings } from "@/lib/types";
import { addDays, local, toMin } from "@/lib/util";
import { GroupLabel, PillSwitch } from "../form-kit";
import { saveHours } from "./actions";
import { SaveBar, Section, useDraft, useSave } from "./kit";

type Props = { settings: Settings; keyed: boolean; open: boolean; onToggle: () => void };
type Day = { day: number; open: string; close: string; closed: boolean };
type Special = { date: string; closed: boolean; open: string; close: string; note: string };

const dayNames = ["Niedziela", "Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota"];
const shortDay = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];

const summaryOf = (settings: Pick<Settings, "hours">) =>
  weekGroups(settings)
    .map((g) => `${shortDay[g.from]}${g.from === g.to ? "" : `–${shortDay[g.to]}`} ${g.closed ? "zamknięte" : `${g.open}–${g.close}`}`)
    .join(" · ");

function TimeInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="relative block min-w-0">
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted">{label}</span>
      <input type="time" aria-label={label} required value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className="input tnum !pl-11 max-sm:!pr-2 max-sm:[&::-webkit-calendar-picker-indicator]:hidden" />
    </label>
  );
}

export function HoursSection({ settings, keyed, open, onToggle }: Props) {
  const today = local().date;
  const { draft, set, dirty, reset, commit } = useDraft<{ days: Day[]; special: Special[] }>({
    days: week(settings).map((d) => ({ day: d.day, open: d.open, close: d.close, closed: Boolean(d.closed) })),
    special: settings.specialDays.filter((d) => d.date >= today).map((d) => ({ date: d.date, closed: Boolean(d.closed), open: d.open ?? "10:00", close: d.close ?? "16:00", note: d.note?.pl ?? "" })),
  });
  const { busy, run } = useSave();

  const setDay = (day: number, patch: Partial<Day>) => set({ days: draft.days.map((d) => (d.day === day ? { ...d, ...patch } : d)) });
  const setSpecial = (index: number, patch: Partial<Special>) => set({ special: draft.special.map((s, i) => (i === index ? { ...s, ...patch } : s)) });
  const monday = draft.days[0];
  const allSame = draft.days.every((d) => d.open === monday.open && d.close === monday.close && d.closed === monday.closed);

  const addSpecial = () => {
    let date = addDays(today, 1);
    while (draft.special.some((s) => s.date === date)) date = addDays(date, 1);
    set({ special: [...draft.special, { date, closed: true, open: "10:00", close: "16:00", note: "" }] });
  };

  return (
    <Section id="godziny" icon="clock" title="Godziny otwarcia" summary={summaryOf(settings)} open={open} onToggle={onToggle} dirty={dirty}>
      <ul className="flex flex-col gap-2">
        {draft.days.map((d) => (
          <li key={d.day} className="grid grid-cols-2 items-center gap-x-3 gap-y-2 rounded-2xl bg-fg/4 p-3 sm:grid-cols-[minmax(0,1fr)_auto_11rem_11rem]">
            <p className="min-w-0 pl-1 font-bold">
              {dayNames[d.day]}
              {!d.closed && toMin(d.close) < toMin(d.open) && <span className="block text-xs font-semibold text-muted">zamykasz po północy</span>}
              {!d.closed && d.close === d.open && <span className="block text-xs font-semibold text-bad">te same godziny</span>}
            </p>
            <div className="justify-self-end">
              <PillSwitch on={!d.closed} onChange={(on) => setDay(d.day, { closed: !on })} label={d.closed ? "zamknięte" : "otwarte"} />
            </div>
            {d.closed ? (
              <p className="col-span-2 pl-1 text-sm text-muted sm:col-span-2 sm:text-right">Tego dnia nie pracujemy.</p>
            ) : (
              <>
                <TimeInput label="od" value={d.open} onChange={(v) => setDay(d.day, { open: v })} />
                <TimeInput label="do" value={d.close} onChange={(v) => setDay(d.day, { close: v })} />
              </>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-soft btn-sm mt-3" disabled={allSame} onClick={() => set({ days: draft.days.map((d) => ({ ...d, open: monday.open, close: monday.close, closed: monday.closed })) })}>
        <Icon name="copy" size={16} /> Skopiuj poniedziałek na wszystkie dni
      </button>

      <GroupLabel className="mb-1 mt-8">Dni wyjątkowe</GroupLabel>
      <p className="mb-3 text-sm text-muted">Święta, urlop, impreza zamknięta. Taki dzień wygrywa z tygodniem powyżej, a po fakcie sam znika z listy.</p>
      {draft.special.length > 0 && (
        <ul className="mb-3 flex flex-col gap-3">
          {draft.special.map((s, i) => (
            <li key={i} className="rounded-2xl bg-fg/4 p-3">
              <div className="flex items-center gap-2">
                <input type="date" aria-label="Data" min={today} required value={s.date} onChange={(e) => e.target.value && setSpecial(i, { date: e.target.value })} className="input tnum min-w-0 flex-1" />
                <button type="button" aria-label="Usuń ten dzień" onClick={() => set({ special: draft.special.filter((_, j) => j !== i) })} className="grid size-11 shrink-0 place-items-center rounded-full text-muted transition hover:bg-bad/10 hover:text-bad active:scale-90">
                  <Icon name="trash" size={20} />
                </button>
              </div>
              <Segmented
                className="mt-2.5"
                size="sm"
                value={s.closed ? "closed" : "hours"}
                onChange={(v) => setSpecial(i, { closed: v === "closed" })}
                options={[
                  { value: "closed", label: "Zamknięte" },
                  { value: "hours", label: "Inne godziny" },
                ]}
              />
              {!s.closed && (
                <div className="mt-2.5 grid grid-cols-2 gap-3">
                  <TimeInput label="od" value={s.open} onChange={(v) => setSpecial(i, { open: v })} />
                  <TimeInput label="do" value={s.close} onChange={(v) => setSpecial(i, { close: v })} />
                </div>
              )}
              <input aria-label="Dopisek dla gości" value={s.note} maxLength={120} onChange={(e) => setSpecial(i, { note: e.target.value })} placeholder="Dopisek dla gości, np. Wigilia (nie musi być)" className="input mt-2.5" />
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-soft btn-sm" onClick={addSpecial}>
        <Icon name="plus" size={16} /> Dodaj dzień wyjątkowy
      </button>
      {draft.special.some((s) => s.note.trim()) && <p className="mt-3 text-sm text-muted">{keyed ? "Dopiski piszesz po polsku — wersję angielską i włoską dodamy przy zapisie." : "Dopiski piszesz po polsku i tak też zobaczą je goście w innych językach."}</p>}

      <SaveBar dirty={dirty} busy={busy} onSave={() => run(() => saveHours(draft), commit)} onReset={reset} label="Zapisz godziny" />
    </Section>
  );
}
