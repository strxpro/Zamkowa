"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Dots } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import type { Settings } from "@/lib/types";
import { cx } from "@/lib/util";
import { Card, SectionTitle } from "../ui";
import { Toggle } from "../ui-client";
import { saveRules } from "./actions";

type Rules = Settings["reservations"];

/** Chips for the usual values + the current one if it is unusual. One tap, no keyboard. */
function Choice({ label, hint, value, options, unit, onChange }: { label: string; hint?: string; value: number; options: number[]; unit: (n: number) => string; onChange: (n: number) => void }) {
  const all = [...new Set([...options, value])].sort((a, b) => a - b);
  return (
    <div>
      <p className="font-semibold">{label}</p>
      {hint && <p className="text-sm text-muted">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {all.map((n) => (
          <button key={n} type="button" aria-pressed={n === value} onClick={() => onChange(n)} className={cx("chip min-h-11 px-3.5 tnum", n === value && "chip-accent")}>
            {unit(n)}
          </button>
        ))}
      </div>
    </div>
  );
}

const min = (n: number) => (n === 0 ? "bez" : n < 60 ? `${n} min` : n % 60 === 0 ? `${n / 60} h` : `${String(n / 60).replace(".", ",")} h`);

/** The booking rules: who can book online, how long a visit is, what the guest is told. */
export function RulesForm({ rules }: { rules: Rules }) {
  const [r, setR] = useState<Rules>(rules);
  const [busy, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const dirty = JSON.stringify(r) !== JSON.stringify(rules);
  const put = <K extends keyof Rules>(key: K, value: Rules[K]) => setR((prev) => ({ ...prev, [key]: value }));
  const save = (next: Rules) =>
    saveRules(next).then((out) => {
      if (out.error) throw new Error(out.error);
      router.refresh();
    });

  return (
    <Card>
      <SectionTitle>Zasady rezerwacji</SectionTitle>
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-fg/[0.05] p-3.5">
          <div>
            <p className="font-semibold">Rezerwacje online</p>
            <p className="text-sm text-muted">Wyłączone: na stronie zostaje tylko prośba o telefon.</p>
          </div>
          <Toggle
            checked={r.enabled}
            onChange={(v) => {
              put("enabled", v);
              return save({ ...rules, enabled: v });
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-fg/[0.05] p-3.5">
          <div>
            <p className="font-semibold">Potwierdzaj automatycznie</p>
            <p className="text-sm text-muted">Wyłączone: każda rezerwacja czeka, aż klikniesz „Potwierdź” tutaj albo w Telegramie.</p>
          </div>
          <Toggle
            checked={r.autoConfirm}
            onChange={(v) => {
              put("autoConfirm", v);
              return save({ ...rules, autoConfirm: v });
            }}
          />
        </div>
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <Choice label="Godziny do wyboru co" value={r.slotMin} options={[15, 30, 60]} unit={min} onChange={(n) => put("slotMin", n)} />
        <Choice label="Długość wizyty" hint="Na tyle blokujemy stolik." value={r.durationMin} options={[60, 90, 120, 150, 180]} unit={min} onChange={(n) => put("durationMin", n)} />
        <Choice label="Najwcześniej za" hint="Ile wcześniej trzeba zarezerwować online." value={r.leadMin} options={[0, 30, 60, 120, 240]} unit={min} onChange={(n) => put("leadMin", n)} />
        <Choice label="Największa grupa online" hint="Większe prosimy o telefon." value={r.maxGuests} options={[6, 8, 10, 12, 16, 20]} unit={(n) => `${n} os.`} onChange={(n) => put("maxGuests", n)} />
        <Choice label="Uprzedzamy o opóźnieniu" hint="Gość widzi: „stolik może być gotowy do … min później”." value={r.delayMin} options={[0, 10, 15, 20, 30]} unit={min} onChange={(n) => put("delayMin", n)} />
        <Choice label="Przypomnienie przed wizytą" hint="E-mail do gościa." value={r.reminderHours} options={[0, 2, 3, 6, 24]} unit={(n) => (n === 0 ? "bez" : `${n} h`)} onChange={(n) => put("reminderHours", n)} />
        <Choice label="Kalendarz otwarty na" value={r.maxDaysAhead} options={[14, 30, 60, 90]} unit={(n) => `${n} dni`} onChange={(n) => put("maxDaysAhead", n)} />
      </div>

      <div className="mt-5 flex items-center gap-3">
        <button
          type="button"
          className="btn"
          disabled={!dirty || busy}
          onClick={() =>
            start(async () => {
              try {
                await save(r);
                toast("Zasady rezerwacji zapisane.", { icon: "check" });
              } catch (e) {
                toast((e as Error).message, { tone: "bad" });
              }
            })
          }
        >
          {busy ? <Dots /> : "Zapisz zasady"}
        </button>
        {dirty && <span className="text-sm text-muted">Masz niezapisane zmiany.</span>}
      </div>
    </Card>
  );
}
