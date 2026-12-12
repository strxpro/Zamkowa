"use client";
import { useEffect, useMemo, useState } from "react";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { byOrder } from "@/lib/menu";
import type { MenuCategory, MenuItem } from "@/lib/types";
import { money } from "@/lib/util";
import { MoneyInput, parseDecimal, parseZl } from "../form-kit";
import { SidePanel } from "../side-panel";
import { Toggle } from "../ui-client";
import { raisePrices } from "./actions";
import { plural, pricePreview, type PriceRule } from "./logic";

/** "Podnieś ceny w kategorii o … zł / %": type the amount, read the before → after table, then apply. */
export function BulkPrices({ open, onClose, categories, items, initialCategory, onDone }: { open: boolean; onClose: () => void; categories: MenuCategory[]; items: MenuItem[]; initialCategory?: string; onDone: (changed: MenuItem[]) => void }) {
  const toast = useToast();
  const [categoryId, setCategoryId] = useState(initialCategory ?? "");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<PriceRule["unit"]>("zl");
  const [round, setRound] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setCategoryId(initialCategory ?? categories[0]?.id ?? "");
    setAmount("");
    // start clean on every opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const rule = useMemo<PriceRule | null>(() => {
    const value = unit === "zl" ? parseZl(amount) : parseDecimal(amount);
    return value && value > 0 ? { amount: value, unit, round } : null;
  }, [amount, unit, round]);
  const list = useMemo(() => items.filter((i) => i.categoryId === categoryId).sort(byOrder), [items, categoryId]);
  const rows = useMemo(() => (rule ? pricePreview(list, rule) : []), [list, rule]);
  const changed = rows.filter((r) => r.after !== r.before).length;

  const apply = async () => {
    if (!rule) return;
    setBusy(true);
    try {
      const r = await raisePrices(categoryId, rule);
      if ("error" in r) return toast(r.error, { tone: "bad" });
      onDone(r.items);
      toast(`Nowe ceny zapisane: ${r.items.length} ${plural(r.items.length, "danie", "dania", "dań")}`);
      onClose();
    } catch {
      toast("Nie udało się zmienić cen. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel
      open={open}
      onClose={() => (busy ? undefined : onClose())}
      title="Podnieś ceny"
      subtitle="Najpierw zobaczysz, co się zmieni"
      footer={
        <button type="button" className="btn btn-lg btn-block" disabled={busy || !rule || changed === 0} onClick={() => void apply()}>
          {busy ? <Dots /> : changed ? `Zapisz nowe ceny (${changed})` : "Wpisz, o ile podnieść"}
        </button>
      }
    >
      <div className="flex flex-col gap-5">
        <label className="field">
          <span>Kategoria</span>
          <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name.pl}
              </option>
            ))}
          </select>
        </label>

        <div className="field">
          <span>O ile podnieść</span>
          <div className="flex items-center gap-2">
            <div className="w-32 shrink-0">
              <MoneyInput label="O ile podnieść ceny" value={amount} onChange={setAmount} suffix={unit === "zl" ? "zł" : "%"} placeholder={unit === "zl" ? "np. 2" : "np. 5"} />
            </div>
            <Segmented
              value={unit}
              onChange={setUnit}
              options={[
                { value: "zl", label: "złotych" },
                { value: "percent", label: "procent" },
              ]}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-semibold">Zaokrąglij do 0,50 zł</p>
            <p className="text-sm text-muted">Żeby nie wyszły ceny typu 35,20 zł.</p>
          </div>
          <Toggle checked={round} onChange={setRound} />
        </div>

        {list.length === 0 ? (
          <p className="rounded-2xl bg-fg/5 px-4 py-5 text-center text-muted">W tej kategorii nie ma dań.</p>
        ) : !rule ? (
          <p className="rounded-2xl bg-fg/5 px-4 py-5 text-center text-muted">
            Wpisz kwotę albo procent — pokażę nową cenę {list.length === 1 ? "tego dania" : `każdego z ${list.length} dań`}.
          </p>
        ) : (
          <div>
            <div className="flex items-center justify-between gap-3 px-1 text-xs font-semibold uppercase tracking-wider text-muted">
              <span>Danie</span>
              <span className="flex gap-3">
                <span className="w-16 text-right">Było</span>
                <span className="w-5" />
                <span className="w-16 text-right">Będzie</span>
              </span>
            </div>
            <ul className="mt-1.5 rounded-2xl bg-card px-3 shadow-[0_1px_0_var(--line)]">
              {rows.map((r) => (
                <li key={r.key} className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-sm last:border-0">
                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                  <span className="tnum flex shrink-0 items-center gap-3">
                    <span className="w-16 text-right text-muted">{money(r.before)}</span>
                    <Icon name="arrow" size={14} className="w-5 text-muted" />
                    <span className={`w-16 text-right font-bold ${r.after === r.before ? "text-muted" : ""}`}>{money(r.after)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </SidePanel>
  );
}
