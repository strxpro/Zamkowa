"use client";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { money } from "@/lib/util";
import { setDailyPick } from "./actions";
import { dayName } from "./dashboard-format";
import type { DashboardData, DishLite } from "./dashboard-types";
import { Thumb } from "./form-kit";
import { Badge, Card, SectionTitle } from "./ui";

const price = (d: DishLite) => `${d.from ? "od " : ""}${money(d.price)}`;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");

/** "Polecamy dziś": the dish shown on the home page, with a way to pick another one or return to the daily rotation. */
export function DailyCard({ data, today, dishes, categories, refresh }: { data: DashboardData["daily"]; today: string; dishes: DishLite[]; categories: { id: string; name: string }[]; refresh: () => Promise<void> }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  /** shown at once after a tap, until the server confirms */
  const [chosen, setChosen] = useState<{ mode: "auto" | "manual"; pick: DishLite | null } | null>(null);
  const mode = chosen?.mode ?? data.mode;
  const pick = chosen ? chosen.pick : data.pick;

  const groups = useMemo(() => {
    const q = norm(query.trim());
    const list = q ? dishes.filter((d) => norm(d.name).includes(q)) : dishes;
    return categories.map((c) => ({ ...c, dishes: list.filter((d) => d.categoryId === c.id) })).filter((g) => g.dishes.length);
  }, [dishes, categories, query]);

  const choose = async (dish: DishLite | null) => {
    setBusy(dish?.id ?? "auto");
    setChosen({ mode: dish ? "manual" : "auto", pick: dish ?? data.pick });
    setOpen(false);
    try {
      const r = await setDailyPick(dish?.id ?? null);
      if ("error" in r) toast(r.error, { tone: "bad" });
      else toast(r.ok, { icon: "star" });
      await refresh();
    } catch {
      toast("Nie udało się zapisać. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setChosen(null);
      setBusy(null);
    }
  };

  return (
    <Card>
      <SectionTitle
        action={
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setOpen(true)} disabled={busy !== null}>
            Zmień
          </button>
        }
      >
        Polecamy dziś
      </SectionTitle>

      {pick ? (
        <div className="flex items-center gap-4">
          <Thumb src={pick.image} size={104} className="arch !rounded-b-2xl" />
          <div className="min-w-0">
            <p className="display text-3xl leading-none">{pick.name}</p>
            <p className="tnum mt-1.5 text-muted">{price(pick)}</p>
            <div className="mt-2.5">{mode === "manual" ? <Badge tone="accent">wybrane przez Ciebie</Badge> : <Badge tone="ok">zmienia się samo, codziennie</Badge>}</div>
          </div>
        </div>
      ) : (
        <p className="text-muted">W menu nie ma teraz dania, które można polecić. Oznacz kilka dań jako „może być daniem dnia” w zakładce Menu.</p>
      )}

      {mode === "manual" && <p className="mt-3 text-sm text-muted">To danie zostaje na stronie, dopóki nie wybierzesz innego albo nie wrócisz do automatu.</p>}

      {data.upcoming.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="label">{mode === "manual" ? "Automat podałby w kolejnych dniach" : "W kolejnych dniach"}</p>
          <ul className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {data.upcoming.slice(0, 4).map((u) => (
              <li key={u.date} className="flex min-w-0 items-center gap-2.5">
                <Thumb src={u.dish.image} size={36} className="!rounded-xl" />
                <span className="min-w-0 truncate text-sm">
                  <span className="text-muted">{dayName(today, u.date)}:</span> <span className="font-semibold">{u.dish.name}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Co dziś polecamy?" size="md">
        <button type="button" onClick={() => void choose(null)} className={`mt-1 flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition active:scale-[0.99] ${mode === "auto" ? "bg-accent text-on-accent" : "bg-fg/6"}`}>
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/10">
            <Icon name="refresh" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Automatycznie</span>
            <span className="block text-sm opacity-80">Codziennie inne danie z tych oznaczonych jako „danie dnia”.</span>
          </span>
          {mode === "auto" && <Icon name="check" size={20} />}
        </button>

        <label className="relative mt-4 block">
          <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" className="input !pl-11" placeholder="Szukaj dania" value={query} onChange={(e) => setQuery(e.target.value)} enterKeyHint="search" autoComplete="off" />
        </label>

        {groups.length === 0 && <p className="mt-6 text-center text-muted">Nie ma dania o takiej nazwie.</p>}
        {groups.map((g) => (
          <div key={g.id} className="mt-4">
            <p className="label">{g.name}</p>
            <ul className="mt-1">
              {g.dishes.map((d) => {
                const current = mode === "manual" && pick?.id === d.id;
                return (
                  <li key={d.id}>
                    <button type="button" onClick={() => void choose(d)} className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-fg/4 active:bg-fg/8">
                      <Thumb src={d.image} size={44} className="!rounded-xl" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{d.name}</span>
                        <span className="tnum block text-sm text-muted">{price(d)}</span>
                      </span>
                      {current && <Badge tone="accent">dziś</Badge>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </Sheet>
    </Card>
  );
}
