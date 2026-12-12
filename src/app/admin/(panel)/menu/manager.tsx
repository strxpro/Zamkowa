"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { byOrder } from "@/lib/menu";
import type { MenuCategory, MenuItem } from "@/lib/types";
import { DishThumb } from "@/components/site/dish-art";
import { PillSwitch } from "../form-kit";
import { SortButtons, SortGrip, SortList } from "../sortable";
import { Badge, Card, Empty, Page } from "../ui";
import { reorderItems, setItemFlag } from "./actions";
import { BulkPrices } from "./bulk-prices";
import { CategoriesPanel } from "./categories";
import { blankDraft, copyOf, draftOf, ItemEditor, type Draft } from "./item-editor";
import { fold, plural, priceLabel } from "./logic";

const ALL = "__all";
const sorted = <T extends { order: number }>(list: T[]) => [...list].sort(byOrder);

/**
 * The whole menu on one screen. The browser keeps its own copy of the lists so every tap shows at
 * once (optimistic); each server action answers with the stored documents, and whenever nothing is
 * in flight the lists follow the server again (another phone, the Telegram assistant).
 */
export function MenuManager(props: { categories: MenuCategory[]; items: MenuItem[]; aiKeyed: boolean }) {
  const toast = useToast();
  const [cats, setCats] = useState(() => sorted(props.categories));
  const [items, setItems] = useState(props.items);
  const inFlight = useRef(0);
  useEffect(() => {
    if (inFlight.current > 0) return;
    setCats(sorted(props.categories));
    setItems(props.items);
  }, [props.categories, props.items]);

  const [cat, setCat] = useState(ALL);
  const [query, setQuery] = useState("");
  const [sorting, setSorting] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [panel, setPanel] = useState<"categories" | "prices" | null>(null);

  const mergeItems = (docs: MenuItem[]) =>
    setItems((list) => {
      const fresh = new Map(docs.map((d) => [d.id, d]));
      return [...list.map((i) => fresh.get(i.id) ?? i), ...docs.filter((d) => !list.some((i) => i.id === d.id))];
    });

  /** Optimistic change → server action → keep the server's answer, or undo and say why. */
  async function send<T extends object>(apply: () => void, undo: () => void, call: () => Promise<T | { error: string }>): Promise<T | null> {
    apply();
    inFlight.current++;
    try {
      const r = await call();
      if ("error" in r) {
        undo();
        toast(r.error, { tone: "bad" });
        return null;
      }
      return r;
    } catch {
      undo();
      toast("Nie udało się zapisać. Sprawdź internet i spróbuj jeszcze raz.", { tone: "bad" });
      return null;
    } finally {
      inFlight.current--;
    }
  }

  const flip = async (item: MenuItem, flag: "available" | "orderable", value: boolean) => {
    const patch = (v: boolean) => setItems((list) => list.map((i) => (i.id === item.id ? { ...i, [flag]: v } : i)));
    const r = await send(
      () => patch(value),
      () => patch(!value),
      () => setItemFlag(item.id, flag, value),
    );
    if (!r) return;
    mergeItems([r.item]);
    const name = item.name.pl;
    if (flag === "available") toast(value ? `${name}: znów dostępne` : `${name}: chwilowo niedostępne`, value ? undefined : { tone: "info", icon: "pause" });
    else toast(value ? `${name}: można zamawiać online` : `${name}: tylko na miejscu`, value ? { icon: "scooter" } : { tone: "info", icon: "scooter" });
  };

  const reorder = async (categoryId: string, next: MenuItem[]) => {
    const before = new Map(items.filter((i) => i.categoryId === categoryId).map((i) => [i.id, i.order]));
    const slots = [...before.values()].sort((a, b) => a - b);
    const after = new Map(next.map((i, k) => [i.id, slots[k]]));
    const place = (orders: Map<string, number>) => setItems((list) => list.map((i) => (orders.has(i.id) ? { ...i, order: orders.get(i.id)! } : i)));
    const r = await send(
      () => place(after),
      () => place(before),
      () =>
        reorderItems(
          categoryId,
          next.map((i) => i.id),
        ),
    );
    if (r) mergeItems(r.items);
  };

  /* what is on screen */
  const q = fold(query.trim());
  const groups = useMemo(() => {
    const match = (i: MenuItem) => !q || fold(`${i.name.pl} ${i.name.en ?? ""} ${i.name.it ?? ""} ${i.description.pl ?? ""}`).includes(q);
    return cats
      .filter((c) => q || cat === ALL || c.id === cat)
      .map((category) => ({ category, items: sorted(items.filter((i) => i.categoryId === category.id && match(i))) }))
      .filter((g) => g.items.length || (!q && (cat !== ALL || !items.some((i) => i.categoryId === g.category.id))));
  }, [cats, items, cat, q]);
  const off = items.filter((i) => !i.available).length;
  const canSort = !q;
  const count = (id: string) => items.filter((i) => i.categoryId === id).length;

  const openNew = () => setDraft(blankDraft(cat !== ALL ? cat : (cats[0]?.id ?? "")));

  const chip = (id: string, label: string, n: number, hidden?: boolean) => {
    const on = cat === id && !q;
    return (
      <button key={id} type="button" onClick={() => (setCat(id), setQuery(""))} aria-pressed={on} className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${on ? "bg-accent text-on-accent" : "bg-fg/8 text-fg/80"}`}>
        {hidden && <Icon name="eyeOff" size={15} />}
        {label}
        <span className={`tnum text-xs ${on ? "opacity-80" : "text-muted"}`}>{n}</span>
      </button>
    );
  };

  return (
    <Page
      title="Menu"
      subtitle={`${items.length} ${plural(items.length, "pozycja", "pozycje", "pozycji")} w ${cats.length} ${plural(cats.length, "kategorii", "kategoriach", "kategoriach")}${off ? ` · ${off} chwilowo ${plural(off, "niedostępna", "niedostępne", "niedostępnych")}` : ""}`}
      actions={
        <>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setPanel("categories")}>
            <Icon name="list" size={16} /> Kategorie
          </button>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setPanel("prices")} disabled={!items.length}>
            <Icon name="chart" size={16} /> Podnieś ceny
          </button>
          <button type="button" className="btn btn-sm max-lg:!hidden" onClick={openNew} disabled={!cats.length}>
            <Icon name="plus" size={16} /> Dodaj danie
          </button>
        </>
      }
    >
      {/* sticky search + category chips */}
      <div className="sticky top-0 z-30 -mx-4 -my-2 bg-bg/90 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <div className="flex items-center gap-2">
          <label className="relative block min-w-0 flex-1">
            <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" className="input !min-h-12 !rounded-full !pl-11" placeholder="Szukaj w menu" value={query} onChange={(e) => setQuery(e.target.value)} enterKeyHint="search" autoComplete="off" aria-label="Szukaj w menu" />
          </label>
          <button type="button" onClick={() => setSorting((s) => !s)} disabled={!canSort} aria-pressed={sorting} className={`inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-40 ${sorting ? "bg-accent text-on-accent" : "bg-fg/8"}`}>
            <Icon name={sorting ? "check" : "sort"} size={18} />
            {sorting ? "Gotowe" : "Ułóż"}
          </button>
        </div>
        <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
          {chip(ALL, "Wszystko", items.length)}
          {cats.map((c) => chip(c.id, c.name.pl ?? c.slug, count(c.id), c.hidden))}
        </div>
      </div>

      {sorting && canSort && <p className="-mb-1 text-sm text-muted">Przeciągnij danie za uchwyt z kropkami albo użyj strzałek. Kolejność zapisuje się sama.</p>}

      {cats.length === 0 ? (
        <Empty icon="utensils" title="Menu jest jeszcze puste" text="Zacznij od kategorii, np. „Pizza” albo „Napoje”. Potem dodasz do niej dania." action={<button type="button" className="btn" onClick={() => setPanel("categories")}>Dodaj kategorię</button>} />
      ) : groups.length === 0 ? (
        <Empty icon="search" title="Nic takiego nie ma w menu" text={`Nie ma dania pasującego do „${query.trim()}”.`} action={<button type="button" className="btn btn-soft" onClick={() => setQuery("")}>Pokaż całe menu</button>} />
      ) : (
        groups.map(({ category, items: list }) => (
          <Card key={category.id} pad={false} className="px-4 pb-2 pt-4 sm:px-6 sm:pt-5">
            <header className="flex items-center justify-between gap-3">
              <h2 className="display flex min-w-0 items-center gap-2.5 text-2xl">
                <span className="size-3 shrink-0 rounded-full" style={{ background: `var(--c-${category.accent})` }} />
                <span className="truncate">{category.name.pl}</span>
              </h2>
              <span className="flex shrink-0 items-center gap-2">
                {category.hidden && <Badge tone="warn">ukryta na stronie</Badge>}
                <span className="tnum text-sm text-muted">{list.length}</span>
              </span>
            </header>

            {list.length === 0 ? (
              <p className="py-5 text-muted">
                W tej kategorii nie ma jeszcze dań.{" "}
                <button type="button" className="font-semibold text-accent underline underline-offset-4" onClick={() => setDraft(blankDraft(category.id))}>
                  Dodaj pierwsze
                </button>
              </p>
            ) : sorting && canSort ? (
              <SortList items={list} onReorder={(next) => void reorder(category.id, next)} gap={6} className="py-3">
                {(item, controls) => (
                  <div className="flex items-center gap-2 rounded-2xl bg-bg py-1 pl-1 pr-2">
                    <SortGrip controls={controls} label={item.name.pl ?? ""} />
                    <DishThumb item={item} size={40} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{item.name.pl}</span>
                    <SortButtons controls={controls} label={item.name.pl ?? ""} />
                  </div>
                )}
              </SortList>
            ) : (
              <ul className="mt-1">
                {list.map((item) => (
                  <li key={item.id} className="grid gap-2.5 border-b border-line py-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                    <button type="button" onClick={() => setDraft(draftOf(item))} className="-m-1.5 flex min-w-0 items-center gap-3 rounded-2xl p-1.5 text-left transition hover:bg-fg/4 active:bg-fg/8">
                      <DishThumb item={item} size={56} className={`shrink-0 ${item.available ? "" : "opacity-50 grayscale"}`} />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate font-semibold ${item.available ? "" : "text-muted line-through decoration-1"}`}>{item.name.pl}</span>
                        <span className="tnum block truncate text-sm text-muted">
                          {priceLabel(item)}
                          {item.size ? ` · ${item.size}` : ""}
                        </span>
                      </span>
                      <Icon name="chevron" size={18} className="shrink-0 text-muted" />
                    </button>
                    <div className="grid grid-cols-2 gap-2 sm:flex">
                      <PillSwitch on={item.available} onChange={(v) => void flip(item, "available", v)} label="dostępne" />
                      <PillSwitch on={item.orderable} onChange={(v) => void flip(item, "orderable", v)} label="w dostawie" />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))
      )}

      {/* phone: the screen's main action floats above the tab bar */}
      {cats.length > 0 && !sorting && (
        <button type="button" onClick={openNew} className="btn !fixed bottom-[calc(5.4rem+env(safe-area-inset-bottom))] right-4 z-30 shadow-[0_14px_30px_-12px_rgb(26_19_23/0.6)] lg:!hidden">
          <Icon name="plus" size={20} /> Dodaj danie
        </button>
      )}
      {/* room for the floating button under the last row */}
      <div className="h-14 lg:hidden" aria-hidden="true" />

      <ItemEditor
        draft={draft}
        categories={cats}
        aiKeyed={props.aiKeyed}
        onClose={() => setDraft(null)}
        onSaved={(item, created) => {
          mergeItems([item]);
          setDraft(null);
          toast(created ? `Dodano do menu: ${item.name.pl}` : `Zapisano: ${item.name.pl}`);
        }}
        onDeleted={(id) => {
          const gone = items.find((i) => i.id === id);
          setItems((list) => list.filter((i) => i.id !== id));
          setDraft(null);
          toast(`Usunięto z menu${gone ? `: ${gone.name.pl}` : ""}`, { icon: "trash" });
        }}
        onDuplicate={(id) => {
          const source = items.find((i) => i.id === id);
          if (source) setDraft(copyOf(source));
        }}
      />
      <CategoriesPanel open={panel === "categories"} onClose={() => setPanel(null)} categories={cats} setCategories={setCats} count={count} aiKeyed={props.aiKeyed} track={inFlight} />
      <BulkPrices open={panel === "prices"} onClose={() => setPanel(null)} categories={cats} items={items} initialCategory={cat !== ALL ? cat : cats[0]?.id} onDone={mergeItems} />
    </Page>
  );
}
